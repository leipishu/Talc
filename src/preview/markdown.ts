import MarkdownIt from "markdown-it";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import cpp from "highlight.js/lib/languages/cpp";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import { parseFields, splitFrontMatter } from "../doc/frontmatter";
import type { FeatureFlags } from "../app/features";
import { resolveAsset } from "../editor/assets";
import { installExtensions } from "../ext/markdownRules";
import { replaceWikilinks } from "./wikilink";

/** 只注册常用语言：完整包会把所有语法都塞进包里。 */
const LANGS = {
  bash,
  cpp,
  css,
  diff,
  go,
  java,
  javascript,
  json,
  markdown,
  python,
  rust,
  sql,
  typescript,
  xml,
  yaml,
} as const;

for (const [name, definition] of Object.entries(LANGS)) {
  hljs.registerLanguage(name, definition);
}
hljs.registerAliases(["js", "jsx"], { languageName: "javascript" });
hljs.registerAliases(["ts", "tsx"], { languageName: "typescript" });
hljs.registerAliases(["sh", "shell", "zsh"], { languageName: "bash" });
hljs.registerAliases(["html", "vue"], { languageName: "xml" });
hljs.registerAliases(["yml"], { languageName: "yaml" });
hljs.registerAliases(["md"], { languageName: "markdown" });

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 代码高亮缓存：源码模式下每敲一个字都要重排整篇，代码块本身通常没动。
 *  按「语言 + 原文」做键，够挡住 99% 的重复计算；上限防止长文吃光内存。 */
const HIGHLIGHT_CACHE = new Map<string, string>();
const CACHE_LIMIT = 240;

function highlightCached(code: string, lang: string): string | null {
  const key = `${lang}\u0000${code}`;
  const hit = HIGHLIGHT_CACHE.get(key);
  if (hit !== undefined) return hit;
  if (!hljs.getLanguage(lang)) return null;

  try {
    const value = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
    if (HIGHLIGHT_CACHE.size >= CACHE_LIMIT) {
      const oldest = HIGHLIGHT_CACHE.keys().next().value;
      if (oldest !== undefined) HIGHLIGHT_CACHE.delete(oldest);
    }
    HIGHLIGHT_CACHE.set(key, value);
    return value;
  } catch {
    return null;
  }
}

/** Raw HTML is disabled on purpose: the shipping build renders markdown in Rust
 *  and sanitises against a whitelist. See docs/adr/0002-markdown-pipeline.md */
const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false,
  typographer: false,
  highlight: (code, lang) => {
    const value = lang ? highlightCached(code, lang) : null;
    if (value !== null) {
      return `<pre class="hljs"><code class="language-${lang}">${value}</code></pre>`;
    }
    return `<pre class="hljs"><code>${escapeHtml(code)}</code></pre>`;
  },
});

/** GitHub 的 `> [!TIP]` 之类的提示块。 */
const CALLOUT = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i;

function callouts(instance: MarkdownIt): void {
  instance.core.ruler.after("inline", "talc-callouts", (state) => {
    const tokens = state.tokens;
    for (let index = 0; index < tokens.length; index++) {
      if (tokens[index].type !== "blockquote_open") continue;
      const inline = tokens[index + 2];
      if (!inline || inline.type !== "inline") continue;

      const match = CALLOUT.exec(inline.content);
      const first = inline.children?.[0];
      if (!match || !first || first.type !== "text") continue;

      inline.content = inline.content.slice(match[0].length);
      first.content = first.content.replace(CALLOUT, "");
      tokens[index].attrJoin("class", `callout callout--${match[1].toLowerCase()}`);
    }
  });
}

/** 表格在窄栏里会撑破布局，套一层可横向滚动的容器。 */
function tables(instance: MarkdownIt): void {
  instance.renderer.rules.table_open = () => '<div class="table-wrap"><table>\n';
  instance.renderer.rules.table_close = () => "</table></div>\n";
}

/** 图片地址：相对路径按库根 / 站点静态目录解析，远程地址原样保留。
 *  markdown-it 默认把 `src` 原样输出，本地图片在预览里必然 404。
 *  加载失败由 `preview/images.ts` 在挂上 DOM 之后换成占位卡。 */
function images(instance: MarkdownIt): void {
  instance.renderer.rules.image = (tokens, index, options, _env, self) => {
    const token = tokens[index];
    const src = token.attrGet("src");
    if (src) token.attrSet("src", resolveAsset(src));
    token.attrSet("loading", "lazy");
    return self.renderToken(tokens, index, options);
  };
}

md.use(callouts).use(tables).use(images);
installExtensions(md);

export interface Article {
  title: string;
  date: string;
  tags: string[];
  html: string;
}

function asText(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function asList(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value;
  return typeof value === "string" && value ? [value] : [];
}

const NO_FEATURES: FeatureFlags = { math: false, mermaid: false, canvas: false };

function renderBody(body: string, flags: FeatureFlags): string {
  return md.render(replaceWikilinks(body), { flags });
}

/** 三个模式共用这一份渲染。`flags` 决定公式 / 图表 / 白板块是渲染还是按普通
 *  代码块显示——开关是模式级的，渲染器本身不持有状态。 */
export function renderArticle(src: string, flags: FeatureFlags = NO_FEATURES): Article {
  const front = splitFrontMatter(src);
  const fields = parseFields(front.inner);
  const read = (key: string) => fields.find((field) => field.key === key)?.value;

  return {
    title: asText(read("title")),
    date: asText(read("date")),
    tags: asList(read("tags")),
    html: renderBody(front.body, flags),
  };
}

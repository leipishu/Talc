import markdownIt from "markdown-it";
import type { MarkdownIt } from "markdown-it";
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
import { chevron } from "../app/embedFold";
import { embedOfWiki } from "../editor/embedRef";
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
const md = new markdownIt({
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
    const src = String(token.attrGet("src") ?? "");
    if (src) token.attrSet("src", resolveAsset(src));
    token.attrSet("loading", "lazy");
    return self.renderToken(tokens, index, options);
  };
}

/** 认一条 `![[…]]`：返回引用与结束位置，认不出来返回 null。
 *  拆成独立函数是为了让规则本身只剩"是不是、要不要、推哪个 token"三步。 */
function readEmbed(
  src: string,
  start: number,
  max: number,
): { ref: ReturnType<typeof embedOfWiki>; end: number } | null {
  if (src.charCodeAt(start) !== 0x21) return null;
  if (src.charCodeAt(start + 1) !== 0x5b || src.charCodeAt(start + 2) !== 0x5b) return null;

  const close = src.indexOf("]]", start + 3);
  if (close < 0 || close + 2 > max) return null;
  const inner = src.slice(start + 3, close);
  if (inner.includes("\n") || inner.includes("[") || inner.includes("]")) return null;
  return { ref: embedOfWiki(inner, start, close + 2), end: close + 2 };
}

/** `![[…]]`：图片换成 image token（复用图片规则），笔记换成占位元素。
 *
 *  必须排在 `image` 之前：markdown-it 会把 `![[x]]` 读成"图 + 快捷引用链接"，
 *  等它读完就再也拆不开了。占位元素由 `preview/embeds.ts` 在 DOM 挂上之后
 *  换成真内容——读别的笔记是异步的，同步渲染等不了。
 *
 *  与编辑器共用 `embedOfWiki`：同一段文字在正文与预览里必须是同一种东西。 */
function installEmbeds(instance: MarkdownIt): void {
  instance.inline.ruler.before("image", "talc_embed", (state, silent) => {
    const found = readEmbed(state.src, state.pos, state.posMax);
    if (!found) return false;
    if (silent) return true;

    const { ref, end } = found;
    if (ref.kind === "image") {
      // 沿用 image token：`images` 那条规则会接着解析地址、加懒加载
      const token = state.push("image", "img", 0);
      token.attrs = [
        ["src", ref.src],
        ["alt", ref.alt],
      ];
      if (ref.width) token.attrSet("width", String(ref.width));
      if (ref.height) token.attrSet("height", String(ref.height));
      token.content = ref.alt;
    } else {
      const token = state.push("talc_note_embed", "", 0);
      token.attrs = [
        ["data-note-embed", ref.target],
        ["data-note-sub", ref.block ? `^${ref.block}` : (ref.heading ?? "")],
        ["data-note-alias", ref.alias ?? ""],
      ];
    }
    state.pos = end;
    return true;
  });

  // 结构与 `preview/embeds.ts` 的 `buildEmbedCard` 保持一致：
  // 标题行里是折叠按钮 + 标题，正文单独一段。填充函数按类名找部件。
  instance.renderer.rules.talc_note_embed = (tokens, index) => {
    const token = tokens[index];
    const target = String(token.attrGet("data-note-embed") ?? "");
    const sub = String(token.attrGet("data-note-sub") ?? "");
    const alias = String(token.attrGet("data-note-alias") ?? "");
    return (
      `<span class="pv pv-embed" data-note-embed="${escapeHtml(target)}"` +
      ` data-note-sub="${escapeHtml(sub)}" data-note-alias="${escapeHtml(alias)}">` +
      `<span class="pv-embed__title">` +
      `<button type="button" class="pv-embed__fold ui-hit ui-btn is-bare is-neutral is-sm">${chevron(false)}</button>` +
      `<span class="pv-embed__name">${escapeHtml(alias || target)}</span></span>` +
      `<span class="pv-embed__content"></span></span>`
    );
  };
}

md.use(callouts).use(tables).use(images).use(installEmbeds);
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

/** 块标识（行尾的 `^abc123`）是嵌入用的坐标，不该出现在渲染结果里。
 *  Obsidian 在阅读视图里也是藏起来的——不然每个被引用的段落后面都吊着一串乱码。 */
const BLOCK_ID = /[ \t]+\^[A-Za-z0-9-]+[ \t]*$/gm;

/** 笔记嵌入的正文：同一套渲染，但只出正文。
 *  front-matter 由调用方剥掉（嵌入不该把被嵌笔记的标题、日期再画一遍）。 */
export function renderNoteBody(body: string, flags: FeatureFlags = NO_FEATURES): string {
  return renderBody(body.replace(BLOCK_ID, ""), flags);
}

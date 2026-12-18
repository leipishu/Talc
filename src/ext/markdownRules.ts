import type { MarkdownIt } from "markdown-it";
import type { FeatureFlags } from "../app/features";
import { escapeHtml } from "./html";
import { installFootnotes } from "./footnotes";
import { installHtml } from "./htmlRules";
import { installTaskList } from "./taskList";
import { EMOJI } from "./emoji";
import { scanGithubLinks } from "./github";
import type { StateCore, Token } from "markdown-it";
import { inlineMathAt } from "./mathScan";
import type { ExtKind } from "./blockSource";

/** 渲染时由 `md.render(src, { flags })` 带进来：开关是模式级的，
 *  插件在模块初始化时装一次，渲染时再按 env 决定这一篇要不要认这些块。 */
interface ExtEnv {
  flags?: FeatureFlags;
}

const FENCE_KIND: Record<string, ExtKind> = {
  math: "math",
  latex: "math",
  katex: "math",
  mermaid: "mermaid",
  mmd: "mermaid",
  canvas: "canvas",
  whiteboard: "canvas",
};

/** 占位元素：真正的渲染在 DOM 挂上之后由 `hydrate.ts` 完成——
 *  KaTeX 与 Mermaid 都要按需下载，markdown-it 的同步渲染等不了它们。 */
function blockPlaceholder(kind: ExtKind, body: string): string {
  if (kind === "math") {
    return `<div class="ext-block ext-block--math" data-ext-math="1" data-display="1" data-code="${escapeHtml(body)}"></div>\n`;
  }
  return `<div class="ext-block ext-block--${kind}" data-ext-${kind}="1" data-code="${escapeHtml(body)}"></div>\n`;
}

function inlinePlaceholder(tex: string): string {
  return `<span class="ext-math-inline" data-ext-math="1" data-code="${escapeHtml(tex)}"></span>`;
}

function envFlags(env: unknown): FeatureFlags | undefined {
  return (env as ExtEnv | undefined)?.flags;
}

/** 围栏里的 math/mermaid/canvas：开关打开时换成占位块，关掉时按普通代码块走。 */
function installFence(md: MarkdownIt): void {
  const fallback = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const lang = token.info.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
    const kind = FENCE_KIND[lang];
    if (kind && envFlags(env)?.[kind]) return blockPlaceholder(kind, token.content);
    return fallback
      ? fallback(tokens, idx, options, env, self)
      : self.renderToken(tokens, idx, options);
  };
}

/** 块公式：`$$` 单独成行时一直吃到闭合的 `$$`；单行 `$$x$$` 也认。 */
function installMathBlock(md: MarkdownIt): void {
  md.block.ruler.before(
    "fence",
    "talc_math_block",
    (state, startLine, endLine, silent) => {
      if (!envFlags(state.env)?.math) return false;
      if (state.sCount[startLine] - state.blkIndent >= 4) return false;
      const from = state.bMarks[startLine] + state.tShift[startLine];
      const line = state.src.slice(from, state.eMarks[startLine]);
      if (!line.startsWith("$$")) return false;
      if (silent) return true;

      const rest = line.slice(2).trim();
      if (rest.endsWith("$$") && rest.length > 2) {
        state.push("math_block", "math", 0).content = rest.slice(0, -2).trim();
        state.line = startLine + 1;
        return true;
      }
      if (line.trim() !== "$$") return false;

      let next = startLine;
      let content = "";
      while (++next < endLine) {
        const start = state.bMarks[next] + state.tShift[next];
        const body = state.src.slice(start, state.eMarks[next]);
        if (body.trim() === "$$") break;
        content += `${body}\n`;
      }
      // 没闭合就不当公式：否则后面整篇都会被吃进一个公式块里
      if (next >= endLine) return false;

      const token = state.push("math_block", "math", 0);
      token.block = true;
      token.content = content.trim();
      token.markup = "$$";
      token.map = [startLine, next + 1];
      state.line = next + 1;
      return true;
    },
    { alt: ["paragraph", "reference", "blockquote", "list"] },
  );
}

/** 行内公式 `$x$`。货币写法（`$5`、`$5.00`）不当公式：
 *  内容里没有任何字母或命令时直接放弃，宁可漏渲染也不要把价格标红。 */
function installMathInline(md: MarkdownIt): void {
  md.inline.ruler.before("escape", "talc_math_inline", (state, silent) => {
    if (!envFlags(state.env)?.math) return false;
    // 与编辑器共用同一套识别口径：两边各写一份正则迟早会漂移
    const span = inlineMathAt(state.src, state.pos, state.posMax);
    if (!span) return false;
    if (!silent) state.push("math_inline", "math", 0).content = span.tex;
    state.pos = span.to;
    return true;
  });
}

function installRenderers(md: MarkdownIt): void {
  md.renderer.rules.math_block = (tokens, idx) => blockPlaceholder("math", tokens[idx].content);
  md.renderer.rules.math_inline = (tokens, idx) => inlinePlaceholder(tokens[idx].content);
}

/** `:rocket:` 之类的 GitHub shortcode。认不出来的保持原样。 */
function installEmoji(md: MarkdownIt): void {
  md.inline.ruler.before("text", "talc_emoji", (state, silent) => {
    if (state.src.charCodeAt(state.pos) !== 0x3a) return false;
    const rest = state.src.slice(state.pos, state.posMax);
    const match = /^:([a-z0-9_+-]+):/.exec(rest);
    if (!match) return false;
    const emoji = EMOJI[match[1]];
    if (!emoji) return false;
    if (!silent) state.push("text", "", 0).content = emoji;
    state.pos += match[0].length;
    return true;
  });
}

/** GitHub 语法 → 链接。只在开关打开时展开；不认识标记时原样留在正文。
 *
 *  inline 规则必须排在 `text` / `linkify` 前面：linkify 会把
 *  `proj="https://…"` 里的地址拆成独立链接，等它拆完就拼不回完整语法了。
 *  链接文字里的语法（`linkLevel > 0`）在这里直接跳过，不会嵌套 `<a>`。 */
function installGithubInline(md: MarkdownIt): void {
  md.inline.ruler.before("text", "talc_github", (state, silent) => {
    if (!envFlags(state.env)?.github) return false;
    if (state.linkLevel > 0) return false;
    const rest = state.src.slice(state.pos, state.posMax);
    if (rest[0] !== "@" && rest[0] !== "#") return false;
    const link = scanGithubLinks(rest, 0)[0];
    if (!link || link.from !== 0) return false;
    if (!silent) {
      const open = state.push("link_open", "a", 1);
      open.attrSet("href", link.href);
      open.attrSet("title", link.project ?? link.href);
      open.attrJoin("class", `gh-link gh-${link.kind}`);
      const body = state.push("text", "", 0);
      body.content = link.label;
      state.push("link_close", "a", -1);
    }
    state.pos += link.to;
    return true;
  });
}

/** 兜底：万一某段文字在 inline 之后才成形，这里再按链接边界展开一次。 */
function expandGithub(state: StateCore): void {
  if (!envFlags(state.env)?.github) return;
  for (const token of state.tokens) {
    if (token.type !== "inline" || !token.children) continue;
    const next: Token[] = [];
    let inLink = 0;
    for (const child of token.children) {
      if (child.type === "link_open") inLink += 1;
      if (child.type === "link_close") inLink -= 1;
      if (inLink > 0 || child.type !== "text" || !child.content.includes("[")) {
        next.push(child);
        continue;
      }
      next.push(...githubTokens(state, child.content));
    }
    token.children = next;
  }
}

/** 把一段文字拆成「文字 + GitHub 链接」的 token 序列。
 *  直观标记不出现在预览里：预览永远是"渲染后"的样子。 */
function githubTokens(state: StateCore, text: string): Token[] {
  const out: Token[] = [];
  let at = 0;
  for (const link of scanGithubLinks(text, 0)) {
    if (link.from > at) {
      const plain = new state.Token("text", "", 0);
      plain.content = text.slice(at, link.from);
      out.push(plain);
    }
    const open = new state.Token("link_open", "a", 1);
    open.attrSet("href", link.href);
    open.attrSet("title", link.project ?? link.href);
    open.attrJoin("class", `gh-link gh-${link.kind}`);
    const body = new state.Token("text", "", 0);
    body.content = link.label;
    const close = new state.Token("link_close", "a", -1);
    out.push(open, body, close);
    at = link.to;
  }
  if (at < text.length) {
    const tail = new state.Token("text", "", 0);
    tail.content = text.slice(at);
    out.push(tail);
  }
  return out;
}

export function installExtensions(md: MarkdownIt): void {
  installFence(md);
  installMathBlock(md);
  installMathInline(md);
  installRenderers(md);
  installFootnotes(md);
  installHtml(md);
  installTaskList(md);
  // 必须排在 linkify 之前：linkify 会把 proj="https://…" 里的地址拆成
  // text + link_open，等它拆完就再也拼不回完整语法了。
  installGithubInline(md);
  md.core.ruler.before("linkify", "talc_github", expandGithub);
  installEmoji(md);
}

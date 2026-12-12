import type { MarkdownIt } from "markdown-it";
import type { FeatureFlags } from "../app/features";
import { escapeHtml } from "./html";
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
    if (state.src.charCodeAt(state.pos) !== 0x24) return false;
    if (state.src.charCodeAt(state.pos + 1) === 0x24) return false;

    let end = state.pos + 1;
    while (end < state.posMax) {
      const ch = state.src.charCodeAt(end);
      if (ch === 0x5c) {
        end += 2;
        continue;
      }
      if (ch === 0x24) break;
      if (ch === 0x0a) return false;
      end++;
    }
    if (end >= state.posMax || end === state.pos + 1) return false;

    const tex = state.src.slice(state.pos + 1, end);
    if (/^\s|\s$/.test(tex) || /^[\d\s.,]+$/.test(tex)) return false;
    if (!silent) state.push("math_inline", "math", 0).content = tex;
    state.pos = end + 1;
    return true;
  });
}

function installRenderers(md: MarkdownIt): void {
  md.renderer.rules.math_block = (tokens, idx) => blockPlaceholder("math", tokens[idx].content);
  md.renderer.rules.math_inline = (tokens, idx) => inlinePlaceholder(tokens[idx].content);
}

export function installExtensions(md: MarkdownIt): void {
  installFence(md);
  installMathBlock(md);
  installMathInline(md);
  installRenderers(md);
}

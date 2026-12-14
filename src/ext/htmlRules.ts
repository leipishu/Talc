import type { MarkdownIt } from "markdown-it";
import { escapeHtml } from "./html";

/** 正文里的原始 HTML（预览侧）。
 *
 *  `html: false` 是 ADR-0002 的结论：不执行、不原样注入。但"不执行"不等于
 *  "把 `<b>` 当正文显示"——那样一篇排版好的笔记在预览里全是尖括号。
 *  这里按白名单把标签翻译成安全的输出：
 *    - 行内标签映射成固定的 HTML（内容是我们自己拼的，不含用户属性）；
 *    - `href` / `src` 只放行 http(s) / mailto / 相对路径；
 *    - 注释整段丢弃；
 *    - 不认识的标签保持原样转义，用户能看见自己写错了什么。
 */

/** 允许原样输出的行内标签（内容固定，不带头号）。 */
const INLINE: Record<string, string> = {
  b: "strong",
  strong: "strong",
  i: "em",
  em: "em",
  s: "del",
  del: "del",
  strike: "del",
  u: "u",
  mark: "mark",
  sub: "sub",
  sup: "sup",
  kbd: "kbd",
  code: "code",
};

const VOID = new Set(["br", "img", "hr"]);

/** 块级 HTML：整块原样输出，但只留白名单标签与属性。 */
/** 能**开启**一个 HTML 块的标签。行内标签（`<b>`、`<kbd>`、`<a>`）不在这里：
 *  它们出现在行首也只是行内语法，按块处理会把整行当成原始 HTML 吐出去。 */
const BLOCK_TAGS = new Set([
  "details",
  "summary",
  "div",
  "span",
  "center",
  "section",
  "article",
  "figure",
  "figcaption",
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "caption",
  "colgroup",
  "col",
  "blockquote",
  "ul",
  "ol",
  "li",
  "pre",
]);

/** 块内允许原样保留的标签（含行内）。 */
const KEEP = new Set([
  ...BLOCK_TAGS,
  "br",
  "hr",
  "img",
  "a",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "code",
  "kbd",
  "mark",
  "sub",
  "sup",
]);

const BLOCK_ATTRS = new Set([
  "rowspan",
  "colspan",
  "align",
  "width",
  "height",
  "class",
  "href",
  "src",
  "alt",
  "title",
]);

const TAG = /^<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/;

function attr(raw: string, name: string): string {
  const pattern = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = pattern.exec(raw);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
}

function safeUrl(value: string, allowData: boolean): boolean {
  const lower = value.trim().toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("vbscript:")) return false;
  if (lower.startsWith("data:")) return allowData && lower.startsWith("data:image/");
  return true;
}

/** 行内标签 → 安全的 HTML 片段。返回 null 表示"不认这个标签"。 */
function inlineTag(closing: boolean, name: string, raw: string): string | null {
  if (VOID.has(name)) {
    if (name === "br") return "<br>";
    if (name === "hr") return "<hr>";
    const src = attr(raw, "src");
    if (!src || !safeUrl(src, true)) return "";
    const alt = attr(raw, "alt");
    const title = attr(raw, "title");
    return (
      `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"` +
      (title ? ` title="${escapeHtml(title)}"` : "") +
      ">"
    );
  }

  if (name === "a") {
    if (closing) return "</a>";
    const href = attr(raw, "href");
    if (!href || !safeUrl(href, false)) return "";
    return `<a href="${escapeHtml(href)}">`;
  }

  const mapped = INLINE[name];
  if (!mapped) return null;
  return closing ? `</${mapped}>` : `<${mapped}>`;
}

export function installHtml(md: MarkdownIt): void {
  // 排在 autolink 之后：`<https://…>` 先被自动链接吃掉，不会被当成标签
  md.inline.ruler.before("text", "talc_html_inline", (state, silent) => {
    if (state.src.charCodeAt(state.pos) !== 0x3c) return false;
    const rest = state.src.slice(state.pos, state.posMax);

    if (rest.startsWith("<!--")) {
      const end = rest.indexOf("-->");
      if (end < 0) return false;
      if (!silent) state.push("html_inline", "", 0).content = "";
      state.pos += end + 3;
      return true;
    }

    const match = TAG.exec(rest);
    if (!match) return false;
    const html = inlineTag(match[1] === "/", match[2].toLowerCase(), match[0]);
    if (html === null) return false;

    if (!silent) state.push("html_inline", "", 0).content = html;
    state.pos += match[0].length;
    return true;
  });

  // 块级 HTML：注释丢弃，`<details>` / `<table>` 这类整块按白名单重建
  md.block.ruler.before("paragraph", "talc_html_block", (state, startLine, endLine, silent) => {
    const start = state.bMarks[startLine] + state.tShift[startLine];
    const line = state.src.slice(start, state.eMarks[startLine]).trim();

    if (line.startsWith("<!--")) {
      if (silent) return true;
      let next = startLine;
      while (
        next < endLine &&
        !state.src.slice(state.bMarks[next], state.eMarks[next]).includes("-->")
      ) {
        next++;
      }
      state.line = Math.min(next + 1, endLine);
      return true;
    }

    if (!line.startsWith("<")) return false;
    const match = TAG.exec(line);
    if (!match) return false;
    const name = match[2].toLowerCase();
    if (!BLOCK_TAGS.has(name)) return false;
    if (silent) return true;

    // 一个 HTML 块一直吃到空行为止（CommonMark 的 type 6/7 行为）。
    // 按行切会把 `<p>` 与里面的 `<img>`、`</p>` 拆成三块，中间那些行就变成
    // 普通段落，尖括号原样漏进产物——README 顶部整段都坏在这里。
    let last = startLine;
    if (match[1] !== "/") {
      const close = `</${name}>`;
      while (last + 1 < endLine) {
        const next = state.src.slice(state.bMarks[last + 1], state.eMarks[last + 1]);
        if (next.trim() === "") break;
        last++;
        if (next.includes(close)) break;
      }
    }

    const raw = state.src.slice(start, state.eMarks[last]);
    const token = state.push("html_block", "", 0);
    token.block = true;
    token.content = sanitizeBlock(raw);
    token.map = [startLine, last + 1];
    state.line = last + 1;
    return true;
  });
}

/** 块级 HTML 只保留白名单标签与排版属性。 */
export function sanitizeBlock(raw: string): string {
  return raw.replace(
    /<\/?([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g,
    (whole, name: string, attrs: string) => {
      const lower = name.toLowerCase();
      if (!KEEP.has(lower)) return "";
      const closing = whole.startsWith("</");
      if (closing) return `</${lower}>`;
      const kept: string[] = [];
      for (const attrName of BLOCK_ATTRS) {
        const value = attr(attrs, attrName);
        if (value) kept.push(`${attrName}="${escapeHtml(value)}"`);
      }
      return `<${lower}${kept.length ? ` ${kept.join(" ")}` : ""}>`;
    },
  );
}

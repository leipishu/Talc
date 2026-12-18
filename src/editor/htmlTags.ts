/** 正文原始 HTML 的标签层工具：属性读取、尺寸、对齐、GitHub 明暗模式后缀。
 *
 *  编辑器（行内装饰与整块 widget）和预览共用同一套口径，避免"这边认、
 *  那边不认"。这里只做纯字符串处理，不碰 DOM，也不依赖 CodeMirror。 */

export interface HtmlTag {
  from: number;
  to: number;
  name: string;
  closing: boolean;
  selfClosing: boolean;
  raw: string;
  attrs: string;
}

const TAG = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
const COMMENT = /<!--[\s\S]*?(?:-->|$)/g;

/** 注释区间：里面的 `<b>` 是注释文字，不是标签。 */
function commentRanges(text: string): [number, number][] {
  const out: [number, number][] = [];
  COMMENT.lastIndex = 0;
  let match = COMMENT.exec(text);
  while (match) {
    out.push([match.index, match.index + match[0].length]);
    match = COMMENT.exec(text);
  }
  return out;
}

function insideComment(index: number, ranges: [number, number][]): boolean {
  return ranges.some(([from, to]) => index >= from && index < to);
}

/** 扫描一段文本里的标签。位置相对传入的 `text`，调用方自己加偏移。 */
export function scanTags(text: string): HtmlTag[] {
  const out: HtmlTag[] = [];
  const comments = commentRanges(text);
  TAG.lastIndex = 0;
  let match = TAG.exec(text);
  while (match) {
    if (!insideComment(match.index, comments)) {
      out.push({
        from: match.index,
        to: match.index + match[0].length,
        name: match[2].toLowerCase(),
        closing: match[1] === "/",
        selfClosing: /\/\s*$/.test(match[3]),
        raw: match[0],
        attrs: match[3],
      });
    }
    match = TAG.exec(text);
  }
  return out;
}

/** 读取属性值。要求属性名前面是空白或开头，避免 `data-src=` 被当成 `src=`。 */
export function attr(attrs: string, name: string): string {
  const pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = pattern.exec(attrs);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
}

/** 对齐方式：`align="center"` 或 `style="text-align:center"`。 */
export function alignOf(attrs: string): string {
  const direct = attr(attrs, "align").trim().toLowerCase();
  if (direct === "left" || direct === "center" || direct === "right") return direct;
  const style = attr(attrs, "style");
  const match = /text-align\s*:\s*(left|center|right)/i.exec(style);
  return match ? match[1].toLowerCase() : "";
}

const LENGTH = /^\d+(?:\.\d+)?$/;
const CSS_LENGTH = /^\d+(?:\.\d+)?(?:%|px|em|rem|vw|vh|vmin|vmax|pt|ch|ex|cm|mm|in)$/i;

/** HTML 的 `width` / `height` 属性 → CSS 值。
 *  `88` → `88px`，`100%` → `100%`；认不出来的（`auto`、乱写）返回空串。 */
export function cssLength(value: string | null | undefined): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  if (LENGTH.test(raw)) return `${raw}px`;
  return CSS_LENGTH.test(raw) ? raw : "";
}

/** GitHub README 的明暗模式图片后缀：`#gh-light-mode-only` / `#gh-dark-mode-only`。
 *  返回隐藏类名；不是这种后缀就返回空串。 */
export function ghModeClass(src: string): string {
  if (/#gh-light-mode-only\b/i.test(src)) return "is-light-only";
  if (/#gh-dark-mode-only\b/i.test(src)) return "is-dark-only";
  return "";
}

export type HtmlBlockKind = "table" | "html" | "details" | "raw";

/** 一段 HTML 块该由谁接管：
 *  - `table`：交给可编辑表格 widget；
 *  - `html`：整块渲染成只读 HTML widget（点击露出源码）；
 *  - `details` / `raw`：保留逐行标签处理（`<details>` 里有 Markdown，注释单独压暗）。 */
export function htmlBlockKind(raw: string): HtmlBlockKind {
  const head = raw.trimStart().toLowerCase();
  if (head.startsWith("<table")) return "table";
  if (head.startsWith("<!--") || head.startsWith("</")) return "raw";
  if (head.startsWith("<details") || head.startsWith("<summary")) return "details";
  return "html";
}

import { syntaxTree } from "@codemirror/language";
import { summaryToggle } from "./detailsToggle";
import { Decoration, WidgetType } from "@codemirror/view";
import type { EditorState, Range } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { lineOf, markOf } from "./deco";
import { isHtmlRevealed } from "./htmlReveal";
import type { Sink } from "./marks";
import { resolveAsset } from "./assets";

/** 正文里的原始 HTML。
 *
 *  编辑器里不执行 HTML（ADR-0002），但也不该把 `<b>`、`<kbd>`、`<details>`
 *  当正文摆着看：那样一篇排版好的笔记在直观模式下全是尖括号。
 *  这里做四件事：
 *    1. 把标签本身收起来（混合模式压暗），内容照常显示；
 *    2. 按标签名给内容套上对应的行内样式（粗体、下划线、上下标、代码……）；
 *    3. `<img>` 直接显示成图片、`<h1>`…`<h6>` 按标题排版、`<table>` 画成表格；
 *    4. 注释保留（压暗）——写作时要能看见自己写的那段注释在哪。
 *
 *  标签之间的配对按行内栈匹配；跨行容器（`<details>`）只收标签，
 *  内容本来就由块级解析正常排版。 */

const MARK: Record<string, string> = {
  b: "cm-strong",
  strong: "cm-strong",
  i: "cm-em",
  em: "cm-em",
  s: "cm-strike",
  del: "cm-strike",
  strike: "cm-strike",
  u: "cm-underline",
  mark: "cm-mark",
  sub: "cm-sub",
  sup: "cm-sup",
  kbd: "cm-inline-code",
  code: "cm-inline-code",
  a: "cm-link",
};

const VOID = new Set(["br", "img", "hr", "wbr", "input", "source", "col"]);

/** 认识的块级标签：这些标签本身要收起来。
 *
 *  不在这张表里的 `<…>` 一律按正文留着——以前没有白名单，`<https://a.b>`
 *  被当成名叫 `https` 的标签整段收掉，自动链接那一行就只剩冒号。 */
const BLOCK = new Set([
  "p",
  "div",
  "span",
  "center",
  "section",
  "article",
  "figure",
  "figcaption",
  "details",
  "summary",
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
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "hr",
  "br",
  "img",
]);

/** 一行里出现的标签。`<!--` 之类不会匹配：标签名必须是字母开头。 */
const TAG = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;

/** 标签收起用原子替换：光标与选区跳过它，不会"选中一段看不见的尖括号"。 */
const TAG_HIDE = Decoration.replace({ atomic: true });

class BreakWidget extends WidgetType {
  override toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-html-br";
    span.textContent = "↵";
    return span;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

const BR = Decoration.replace({ widget: new BreakWidget() });

/** `<img>` 在编辑器里就是一张图。点它不弹编辑框——改地址要回源码里改，
 *  这里只负责"看得见"。 */
class HtmlImageWidget extends WidgetType {
  constructor(
    private readonly src: string,
    private readonly alt: string,
    private readonly width: string,
  ) {
    super();
  }

  override eq(other: HtmlImageWidget): boolean {
    return other.src === this.src && other.alt === this.alt && other.width === this.width;
  }

  override toDOM(view: { requestMeasure: () => void }): HTMLElement {
    const wrap = document.createElement("span");
    wrap.className = "cm-embed";
    const img = document.createElement("img");
    img.alt = this.alt;
    img.loading = "lazy";
    img.src = resolveAsset(this.src);
    if (this.width) img.style.width = `${this.width}px`;
    img.addEventListener("load", () => view.requestMeasure());
    wrap.append(img);
    return wrap;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

function attr(raw: string, name: string): string {
  const pattern = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = pattern.exec(raw);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
}

function inCode(state: EditorState, pos: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  while (node) {
    if (
      node.name === "FencedCode" ||
      node.name === "CodeBlock" ||
      node.name === "InlineCode" ||
      node.name === "CommentBlock" ||
      node.name === "Comment"
    ) {
      return true;
    }
    node = node.parent;
  }
  return false;
}

interface Open {
  name: string;
  from: number;
  cls: string;
}

/** 一个标签的落点：收起还是压暗。 */
function tagDecoration(from: number, to: number, hideMarks: boolean): Range<Decoration> {
  return hideMarks ? TAG_HIDE.range(from, to) : markOf("cm-mark-dim").range(from, to);
}

/** 收尾标签：把同名开标签到这里的区间套上样式。 */
function closeTag(stack: Open[], name: string, from: number, out: Sink["out"]): void {
  const at = stack.map((open) => open.name).lastIndexOf(name);
  if (at < 0) return;
  const open = stack.splice(at, 1)[0];
  if (from > open.from) out.push(markOf(open.cls).range(open.from, from));
}

function pushImage(
  raw: string,
  from: number,
  to: number,
  hideMarks: boolean,
  out: Sink["out"],
): void {
  const src = attr(raw, "src");
  if (!src) {
    out.push(tagDecoration(from, to, hideMarks));
    return;
  }
  out.push(
    Decoration.replace({
      widget: new HtmlImageWidget(src, attr(raw, "alt"), attr(raw, "width")),
    }).range(from, to),
  );
}

function scanLine(
  state: EditorState,
  line: { from: number; text: string },
  hideMarks: boolean,
  out: Sink["out"],
): void {
  const stack: Open[] = [];
  TAG.lastIndex = 0;
  let match = TAG.exec(line.text);
  while (match) {
    const from = line.from + match.index;
    const to = from + match[0].length;
    if (known(match[2])) applyTag({ state, line, hideMarks, stack, out }, match, from, to);
    match = TAG.exec(line.text);
  }
}

function known(name: string): boolean {
  return MARK[name.toLowerCase()] !== undefined || BLOCK.has(name.toLowerCase());
}

interface TagCtx {
  state: EditorState;
  line: { from: number; text: string };
  hideMarks: boolean;
  stack: Open[];
  out: Sink["out"];
}

function applyTag(ctx: TagCtx, match: RegExpExecArray, from: number, to: number): void {
  const { state, line, hideMarks, stack, out } = ctx;
  const closing = match[1] === "/";
  const name = match[2].toLowerCase();

  if (!closing && name === "img") {
    pushImage(match[0], from, to, hideMarks, out);
    return;
  }
  if (!closing && VOID.has(name)) {
    out.push(name === "br" ? BR.range(from, to) : tagDecoration(from, to, hideMarks));
    return;
  }
  if (closing) {
    closeTag(stack, name, from, out);
    out.push(tagDecoration(from, to, hideMarks));
    return;
  }

  const cls = MARK[name];
  if (cls) stack.push({ name, from: to, cls });
  // `<h2 align="center">`：标签收起来，整行按标题排
  if (match.index === 0 && /^h[1-6]$/.test(name)) {
    out.push(lineOf(`cm-${name}`).range(line.from));
  }
  // `<summary>` 标签换成一个折叠三角：点它折叠 / 展开正文
  const toggle = name === "summary" && hideMarks ? summaryToggle(state, line, to) : null;
  out.push(toggle ?? tagDecoration(from, to, hideMarks));
}

/** 这一行所在的 HTML 块是不是正露着源码。 */
function revealedAt(state: EditorState, pos: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  while (node) {
    if (node.name === "HTMLBlock") return isHtmlRevealed(state, node.from, node.to);
    node = node.parent;
  }
  return false;
}

/** 这一行在不在"整块被 widget 接管"的 HTML 块里。 */
function inBlockWidget(state: EditorState, pos: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  while (node) {
    if (node.name === "HTMLBlock") {
      const head = state.doc.sliceString(node.from, Math.min(node.from + 8, node.to)).toLowerCase();
      // 只有表格是整块 widget；`<details>` 的标签要照常收起（内容是 Markdown）
      return head.startsWith("<table");
    }
    node = node.parent;
  }
  return false;
}

/** 挂 HTML 装饰。 */
export function pushHtml(sink: Sink, hideMarks: boolean): void {
  const { state, out, clip } = sink;
  const first = state.doc.lineAt(clip.from).number;
  const last = state.doc.lineAt(Math.min(clip.to, state.doc.length)).number;

  for (let number = first; number <= last; number++) {
    const line = state.doc.line(number);
    if (!line.text.includes("<")) continue;
    if (inCode(state, line.from)) continue;
    // 整块被 widget 接管的（表格 / 折叠块）：里面的标签不能再单独收起，
    // 否则会与外层的整块替换叠在一起
    if (inBlockWidget(state, line.from)) continue;
    // 这一块正露着源码：标签压暗而不是收起，用户才好改
    const revealed = revealedAt(state, line.from);
    scanLine(state, line, revealed ? false : hideMarks, out);
  }
}

/** HTML 注释整段压暗：它是给作者看的，得看得见。 */
export function pushComments(sink: Sink): void {
  const { state, out, clip } = sink;
  syntaxTree(state).iterate({
    from: clip.from,
    to: clip.to,
    enter: (node) => {
      if (node.name !== "CommentBlock" && node.name !== "Comment") return;
      const first = state.doc.lineAt(node.from).number;
      const last = state.doc.lineAt(node.to).number;
      for (let number = first; number <= last; number++) {
        const line = state.doc.line(number);
        const from = number === first ? node.from : line.from;
        const to = number === last ? node.to : line.to;
        if (to > from) out.push(markOf("cm-html-comment").range(from, to));
      }
    },
  });
}

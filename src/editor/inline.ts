import type { EditorState, Range } from "@codemirror/state";
import { Decoration, WidgetType } from "@codemirror/view";
import { HIDE, markOf } from "./deco";

/** 自动链接：语法高亮给 URL 上的是灰，这里把配色变量改写成强调色。
 *  不能直接写 `color`——高亮类落在这个 span 的内层，内层的 color 永远赢。 */
const AUTOLINK = Decoration.mark({
  class: "cm-link",
  attributes: {
    style: "--talc-url: var(--accent); text-decoration: underline; text-underline-offset: 2px",
  },
});

/** 无序列表的标记换成一个真正的圆点，所见即所得下才像个列表。 */
class BulletWidget extends WidgetType {
  override toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-bullet";
    span.textContent = "•";
    return span;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

/** 这些标记在直观模式下整段收起。`URL` / `LinkTitle` / `LinkLabel` 不在这里：
 *  它们有的是"链接目标"，有的就是正文本身（自动链接、裸 URL），
 *  一刀切收掉会让整行只剩冒号。见 `handleInline` 里的分岔。 */
const HIDDEN_MARKS = new Set([
  "HeaderMark",
  "EmphasisMark",
  "CodeMark",
  "LinkMark",
  "StrikethroughMark",
  "QuoteMark",
]);

export const INLINE: Record<string, string> = {
  StrongEmphasis: "cm-strong",
  Emphasis: "cm-em",
  InlineCode: "cm-inline-code",
  Link: "cm-link",
  // 自动链接与裸 URL：语法树里是 `Autolink` / 裸 `URL`，
  // 不给它们 cm-link 的话，正文里就是一串没有下划线的普通文字
  Autolink: "cm-link",
};

/** `[[双链]]` 会被 markdown 解析器当成"快捷引用链接"：外层的 `[` 与 `]` 是 LinkMark。
 *  笔记里整段由 `notes/editor/wikiLinks` 上色，这里不能按普通链接把方括号藏掉，
 *  否则正文里只剩 `[名字]`，看起来像少了一半。 */
export function isWikiMark(state: EditorState, from: number, to: number): boolean {
  const text = state.doc.sliceString(from, to);
  const before = from > 0 ? state.doc.sliceString(from - 1, from) : "";
  const after = to < state.doc.length ? state.doc.sliceString(to, to + 1) : "";
  // 解析器把 `[[x]]` 读成"外层方括号 + 一个快捷引用链接"，
  // 所以紧挨着另一个方括号的那一侧都算双链的一部分。
  if (text === "[") return before === "[" || after === "[";
  if (text === "]") return before === "]" || after === "]";
  return false;
}

/** 这个 URL 节点是不是"链接目标"（`[文字](这里)` 里括号中间那段）。
 *  自动链接 `<url>`、裸 URL、裸域名里的 URL 就是可见文字，前面不是 `(`。 */
function isDestination(state: EditorState, from: number): boolean {
  return from > 0 && state.doc.sliceString(from - 1, from) === "(";
}

export interface InlineCtx {
  state: EditorState;
  out: Range<Decoration>[];
  hideMarks: boolean;
  /** 已经被块级逻辑整段收起的起点（围栏）：这里不能再盖一层 */
  hidden: Set<number>;
}

/** 行首前缀的标记连同后面那个空格一起收掉（`### ` 里的空格不该留在正文里）。
 *  行内标记不能这么干：`**粗体** 后面` 的收尾星号后面也有空格，
 *  一起吃掉会把"粗体"和"后面"粘成一串。 */
const BLOCK_PREFIX = new Set(["HeaderMark", "ListMark", "QuoteMark"]);

function pushListMark(from: number, to: number, end: number, ctx: InlineCtx): void {
  const source = ctx.state.doc.sliceString(from, to);
  if (ctx.hideMarks && /^[-*+]$/.test(source)) {
    // 任务列表的方框自己就是条目符号，再画一个圆点就成了两个
    const rest = ctx.state.doc.sliceString(end, Math.min(end + 4, ctx.state.doc.length));
    ctx.out.push(
      /^\s*\[[ xX]\]/.test(rest)
        ? HIDE.range(from, end)
        : Decoration.replace({ widget: new BulletWidget() }).range(from, end),
    );
    return;
  }
  // 有序编号（以及混合模式下的圆点）保留原文，只换颜色：改内容会让行宽跳动
  ctx.out.push(markOf("cm-list-mark").range(from, to));
}

/** 引用式链接的定义行（`[ref]: url "标题"`）不是正文：标签 / 冒号 / 地址分开上色，
 *  整行另有 `cm-ref-def` 行样式（见 blocks.ts）。 */
function handleReference(
  name: string,
  parent: string | undefined,
  from: number,
  to: number,
  ctx: InlineCtx,
): boolean {
  if (parent !== "LinkReference") return false;
  if (name === "LinkLabel") ctx.out.push(markOf("cm-ref-label").range(from, to));
  else if (name === "URL") ctx.out.push(markOf("cm-ref-url").range(from, to));
  else if (name === "LinkMark" || name === "LinkTitle") {
    ctx.out.push(markOf("cm-ref-colon").range(from, to));
  } else return false;
  return true;
}

/** 行内标记的处理：混合模式压暗，所见即所得整段收起。
 *  直观模式没有"正在输入就露出"的例外——见 `marks.ts` 里那段说明。
 *
 *  `parent` 是父节点名：`LinkLabel` 在 `[文字][引用]` 里是标记，
 *  在 `[引用]: url` 的定义行里却是正文。 */
export function handleInline(
  name: string,
  from: number,
  to: number,
  ctx: InlineCtx,
  parent?: string,
): boolean {
  if (ctx.hidden.has(from)) return true;

  const next = ctx.state.doc.sliceString(to, to + 1);
  const end = BLOCK_PREFIX.has(name) && next === " " ? to + 1 : to;

  if (name === "ListMark") {
    pushListMark(from, to, end, ctx);
    return true;
  }

  // 引用定义行：冒号不再被当成 LinkMark 藏掉，标签 / 冒号 / 地址各有一层样式。
  if (handleReference(name, parent, from, to, ctx)) return true;

  // 裸 URL / 裸域名 / 自动链接里的地址：它就是正文，藏掉等于把这句话删了。
  // `<https://…>` 与 `<a@b.c>` 按链接样式（和 markdown 链接一致）；
  // 裸 URL 保持原来的淡色——它在正文里只是"一个地址"，不是可点的链接。
  if (name === "URL" && !isDestination(ctx.state, from)) {
    // 自动链接：把 URL 的配色变量改写成强调色，并补下划线
    if (parent === "Autolink") {
      ctx.out.push(AUTOLINK.range(from, to));
    }
    return true;
  }

  if (!isMark(name)) return false;
  if (isWikiMark(ctx.state, from, to)) return true;
  // 引用块的 `>` 在直观与混合模式里都由块首的装饰引号代替；混合模式若照常
  // 压暗显示，就会和装饰引号同时出现两个引号。
  if (name === "QuoteMark") {
    ctx.out.push(HIDE.range(from, end));
    return true;
  }

  ctx.out.push(ctx.hideMarks ? HIDE.range(from, end) : markOf("cm-mark-dim").range(from, end));
  return true;
}

function isMark(name: string): boolean {
  return HIDDEN_MARKS.has(name) || name === "URL" || name === "LinkTitle" || name === "LinkLabel";
}

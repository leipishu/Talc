import type { EditorState, Range } from "@codemirror/state";
import { Decoration, WidgetType } from "@codemirror/view";
import { HIDE, markOf } from "./deco";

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

const HIDDEN_MARKS = new Set([
  "HeaderMark",
  "EmphasisMark",
  "CodeMark",
  "LinkMark",
  "StrikethroughMark",
  "LinkTitle",
  "QuoteMark",
  "URL",
]);

export const INLINE: Record<string, string> = {
  StrongEmphasis: "cm-strong",
  Emphasis: "cm-em",
  InlineCode: "cm-inline-code",
  Link: "cm-link",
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

/** 行内标记的处理：混合模式压暗，所见即所得整段收起。
 *  直观模式没有"正在输入就露出"的例外——见 `marks.ts` 里那段说明。 */
export function handleInline(name: string, from: number, to: number, ctx: InlineCtx): boolean {
  if (ctx.hidden.has(from)) return true;

  const next = ctx.state.doc.sliceString(to, to + 1);
  const end = BLOCK_PREFIX.has(name) && next === " " ? to + 1 : to;

  if (name === "ListMark") {
    const source = ctx.state.doc.sliceString(from, to);
    if (ctx.hideMarks && /^[-*+]$/.test(source)) {
      // 任务列表的方框自己就是条目符号，再画一个圆点就成了两个
      const rest = ctx.state.doc.sliceString(end, Math.min(end + 4, ctx.state.doc.length));
      ctx.out.push(
        /^\s*\[[ xX]\]/.test(rest)
          ? HIDE.range(from, end)
          : Decoration.replace({ widget: new BulletWidget() }).range(from, end),
      );
      return true;
    }
    // 有序编号（以及混合模式下的圆点）保留原文，只换颜色：改内容会让行宽跳动
    ctx.out.push(markOf("cm-list-mark").range(from, to));
    return true;
  }

  if (!HIDDEN_MARKS.has(name)) return false;
  if (isWikiMark(ctx.state, from, to)) return true;

  if (!ctx.hideMarks) {
    ctx.out.push(markOf("cm-mark-dim").range(from, end));
    return true;
  }

  ctx.out.push(HIDE.range(from, end));
  return true;
}

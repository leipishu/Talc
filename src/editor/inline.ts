import type { EditorState, Range } from "@codemirror/state";
import { Decoration, WidgetType } from "@codemirror/view";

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

export interface InlineCtx {
  state: EditorState;
  out: Range<Decoration>[];
  hideMarks: boolean;
  /** 光标正贴着这段标记（也就是"正在打这几个字符"），该把它原样露出来 */
  typing: (from: number, to: number) => boolean;
}

/** 行内标记的处理：混合模式压暗，所见即所得隐藏（正在输入的标记例外）。 */
export function handleInline(name: string, from: number, to: number, ctx: InlineCtx): boolean {
  // 标记后面那个空格属于标记本身："### " 里的空格不该留在正文里
  const end = ctx.state.doc.sliceString(to, to + 1) === " " ? to + 1 : to;

  if (name === "ListMark" && ctx.hideMarks) {
    const source = ctx.state.doc.sliceString(from, to);
    if (ctx.typing(from, to)) {
      ctx.out.push(Decoration.mark({ class: "cm-mark-live" }).range(from, end));
    } else if (/^[-*+]$/.test(source)) {
      ctx.out.push(Decoration.replace({ widget: new BulletWidget() }).range(from, end));
    }
    return true;
  }

  if (!HIDDEN_MARKS.has(name)) return false;

  if (!ctx.hideMarks) {
    ctx.out.push(Decoration.mark({ class: "cm-mark-dim" }).range(from, end));
    return true;
  }

  // 正在打这几个字符就先原样显示，等触发符（空格 / 回车）把光标推走再收起
  const style = ctx.typing(from, to) ? "cm-mark-live" : null;
  if (style) {
    ctx.out.push(Decoration.mark({ class: style }).range(from, end));
  } else {
    ctx.out.push(Decoration.replace({}).range(from, end));
  }
  return true;
}

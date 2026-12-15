import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { blockKind, lineRange, splitIndent } from "../format";
import type { FormatAction } from "../format";
import { tableActiveFormats } from "../table/domFormat";
import { markStats, type MarkId } from "./inlineMark";
import { linkSpan } from "./linkSpan";

/** 对称标记：两侧各一个符号，可以"选中哪段就改哪段"。 */
const SYMMETRIC: MarkId[] = ["bold", "italic", "strike", "code"];

/** 链接按钮的选中态：选区盖住了链接文字（或整段）才算。
 *  只选中一部分不算——那时候点下去是"先把整段选起来"，不是"取消链接"。 */
function linkOn(state: EditorState, from: number, to: number, kind: "md" | "wiki"): boolean {
  if (to <= from) return false;
  const span = linkSpan(state, from, to);
  if (!span || span.kind !== kind) return false;
  return from <= span.labelFrom && to >= span.labelTo;
}

/** 当前选区（或光标所在行）已经应用的格式。
 *
 *  工具栏与右键菜单靠它显示"选中态"：亮着的按钮点下去就是剥离，
 *  所以判定必须和 `format.ts` 的动作同源——行内用同一套模型
 *  （`inlineMark.markStats`：**选中的每个字符都带着这个格式**才算"亮"），
 *  块级用同一个 `blockKind`。多行选区要求每一行都是同一种才算。
 *
 *  部分带、或者只选中了标记符号，都不算亮：那时点下去是"整体加上"。 */
export function activeFormats(state: EditorState): Set<FormatAction> {
  const active = new Set<FormatAction>();
  const { from, to } = state.selection.main;

  for (const id of SYMMETRIC) {
    if (markStats(state, from, to, id) === "all") active.add(id);
  }
  if (linkOn(state, from, to, "md")) active.add("link");
  if (linkOn(state, from, to, "wiki")) active.add("wiki");

  const range = lineRange(state);
  const kinds = state
    .sliceDoc(range.from, range.to)
    .split("\n")
    .map((line) => blockKind(splitIndent(line)[1]));
  const first = kinds[0];
  if (first && kinds.every((kind) => kind === first)) active.add(first);
  return active;
}

/** 工具栏 / 右键菜单读的当前样式。焦点在表格单元格里时选区属于浏览器，
 *  CodeMirror 的选区停在表格块首，必须改从单元格 DOM 读。 */
export function activeFormatsFor(view: EditorView): Set<FormatAction> {
  return tableActiveFormats(view) ?? activeFormats(view.state);
}

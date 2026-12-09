import type { EditorState } from "@codemirror/state";
import { blockKind, lineRange, splitIndent } from "../format";
import type { FormatAction } from "../format";
import { coveredSpan, enclosing, isWrapped, linkSpan } from "./markState";

/** 行内标记的判定表。与 `format.ts` 的 `wrap` 调用一一对应。
 *  `inside` 为真的标记支持"选区只落在里面"也算生效（加粗、斜体、删除线、行内代码）；
 *  链接不行——`[文字](url)` 里选中一段文字不代表"这一段是链接"。 */
const INLINE: { id: FormatAction; before: string; after: string; inside: boolean }[] = [
  { id: "bold", before: "**", after: "**", inside: true },
  { id: "italic", before: "*", after: "*", inside: true },
  { id: "strike", before: "~~", after: "~~", inside: true },
  { id: "code", before: "`", after: "`", inside: true },
  { id: "link", before: "[", after: "](", inside: false },
  { id: "wiki", before: "[[", after: "]]", inside: false },
];

/** 只截选区前后各几个字判断标记，不把整篇文档复制出来。 */
function inlineOn(state: EditorState, span: { before: string; after: string }): boolean {
  const { from, to } = state.selection.main;
  if (to <= from) return false;
  const pad = Math.max(span.before.length, span.after.length) + 1;
  const start = Math.max(0, from - pad);
  const end = Math.min(state.doc.length, to + pad);
  return isWrapped(state.sliceDoc(start, end), from - start, to - start, span);
}

/** 链接按钮的选中态：选区盖住了链接文字（或整段）才算。
 *  只选中一部分不算——那时候点下去是"先把整段选起来"，不是"取消链接"。 */
function linkOn(state: EditorState, from: number, to: number, kind: "md" | "wiki"): boolean {
  const span = linkSpan(state, from, to);
  if (!span || span.kind !== kind) return false;
  return from <= span.labelFrom && to >= span.labelTo;
}

/** 当前选区（或光标所在行）已经应用的格式。
 *
 *  工具栏与右键菜单靠它显示"选中态"：亮着的按钮点下去就是剥离，
 *  所以判定必须和 `format.ts` 的动作同源——行内用同一组标记，
 *  块级用同一个 `blockKind`。多行选区要求每一行都是同一种才算。
 *
 *  行内标记有三条路：正好被标记包住、选区落在标记里面、选区盖住整段。
 *  只盖住一部分（切进内容又伸出去了）不算——那时点下去是"整体加粗"，
 *  按钮亮着会让人以为是"取消"。 */
export function activeFormats(state: EditorState): Set<FormatAction> {
  const active = new Set<FormatAction>();
  const { from, to } = state.selection.main;
  for (const mark of INLINE) {
    if (inlineOn(state, mark)) {
      active.add(mark.id);
      continue;
    }
    if (mark.inside) {
      if (enclosing(state, from, to, mark) || coveredSpan(state, from, to, mark)) {
        active.add(mark.id);
      }
      continue;
    }
    if (linkOn(state, from, to, mark.id === "link" ? "md" : "wiki")) active.add(mark.id);
  }

  const range = lineRange(state);
  const kinds = state
    .sliceDoc(range.from, range.to)
    .split("\n")
    .map((line) => blockKind(splitIndent(line)[1]));
  const first = kinds[0];
  if (first && kinds.every((kind) => kind === first)) active.add(first);
  return active;
}

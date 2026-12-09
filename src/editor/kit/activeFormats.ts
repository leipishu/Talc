import type { EditorState } from "@codemirror/state";
import { blockKind, lineRange, splitIndent } from "../format";
import type { FormatAction } from "../format";
import { enclosing, isWrapped } from "./markState";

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

/** 当前选区（或光标所在行）已经应用的格式。
 *
 *  工具栏与右键菜单靠它显示"选中态"：亮着的按钮点下去就是剥离，
 *  所以判定必须和 `format.ts` 的动作同源——行内用同一组标记，
 *  块级用同一个 `blockKind`。多行选区要求每一行都是同一种才算。
 *
 *  行内标记有两条路：正好被标记包住，或者选区落在标记里面（选了加粗段的一部分）。 */
export function activeFormats(state: EditorState): Set<FormatAction> {
  const active = new Set<FormatAction>();
  const { from, to } = state.selection.main;
  for (const mark of INLINE) {
    if (inlineOn(state, mark)) active.add(mark.id);
    else if (mark.inside && enclosing(state, from, to, mark)) active.add(mark.id);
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

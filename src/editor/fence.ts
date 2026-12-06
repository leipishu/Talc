import type { EditorState } from "@codemirror/state";

/** 围栏是否已经闭合：末行必须是围栏行，且不能是开头那一行自己。
 *  没闭合的围栏在 markdown 里会一路吃到文末——正文立刻变成代码块，
 *  看起来就像"敲了三个反引号，下文全被吞了"。 */
export function fenceClosed(state: EditorState, from: number, to: number): boolean {
  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(Math.max(from, to - 1)).number;
  if (first === last) return false;
  return /^\s{0,3}(`{3,}|~{3,})\s*$/.test(state.doc.line(last).text);
}

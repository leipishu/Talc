import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { ExtKind } from "../ext/blockSource";
import { openExtEditor } from "../ui/ext/store";

/** 块级元素贴着上一段会被 markdown 当成段落的一部分：前后各留一个空行。 */
function padded(state: EditorState, from: number, insert: string): string {
  const before = from > 0 ? state.sliceDoc(from - 1, from) : "\n";
  const after = from < state.doc.length ? state.sliceDoc(from, from + 1) : "\n";
  const lead = before === "\n" ? "" : "\n";
  const tail = after === "\n" ? "" : "\n";
  return `${lead}${insert}${tail}`;
}

/** 格式栏插入：先开可视化编辑器，确认之后才写进文档——
 *  取消就是没插过，不会留下一个空围栏让用户自己删。 */
export function insertExtBlock(view: EditorView | null, kind: ExtKind): void {
  if (!view) return;
  openExtEditor({
    kind,
    source: "",
    apply: (next) => {
      const { from, to } = view.state.selection.main;
      const insert = padded(view.state, from, next);
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
      });
      view.focus();
    },
  });
}

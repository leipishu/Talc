import type { EditorState } from "@codemirror/state";
import type { ViewUpdate } from "@codemirror/view";
import type { Edit } from "../app/text";

/** 一版全文加上"哪儿变了"。 */
export interface Revision {
  text: string;
  /** 状态被换掉过（切标签、外部重载）时给不出区间——上一版文本可能不是这篇 */
  edit: Edit | undefined;
}

/** 上一版全文的镜像。每次按键 `doc.toString()` 要把整棵文本树摊平一遍，
 *  长文里是几十微秒；改成按 changes 拼接，改动区间之外直接复用。
 *  顺带算出改动区间，字数统计只重数那一段。 */
export function createMirror(): (update: ViewUpdate) => Revision {
  const cache = { state: null as EditorState | null, text: "" };

  return (update) => {
    const swapped = cache.state !== update.startState;
    let text = swapped ? update.startState.doc.toString() : cache.text;

    // A 侧坐标都相对改动前的文档，从后往前改，前面的位置才不会被顶偏
    const edits: { from: number; to: number; insert: string }[] = [];
    update.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
      edits.push({ from: fromA, to: toA, insert: inserted.toString() });
    });

    let from = Number.POSITIVE_INFINITY;
    let to = 0;
    let delta = 0;
    for (let index = edits.length - 1; index >= 0; index--) {
      const edit = edits[index];
      text = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
      from = Math.min(from, edit.from);
      to = Math.max(to, edit.to);
      delta += edit.insert.length - (edit.to - edit.from);
    }

    cache.state = update.state;
    cache.text = text;

    if (swapped || edits.length === 0) return { text, edit: undefined };
    return { text, edit: { from, to, insert: to - from + delta } };
  };
}

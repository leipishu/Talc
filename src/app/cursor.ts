import type { EditorState } from "@codemirror/state";
import { createSignal } from "solid-js";
import { cachedView } from "./modes/view";
import { currentMode, focusPane } from "./modes/state";

export interface CursorPos {
  line: number;
  column: number;
}

/** 状态栏的光标位置：只反映焦点栏，另一栏的编辑不该把它改掉。
 *
 *  这里只负责"显示用"的瞬时值；每个标签自己的 `cursor` 记录在会话里，
 *  两者分工与笔记的 `store/status` 一致。 */
export const [cursor, setCursor] = createSignal<CursorPos | null>(null);

export function reportCursor(state: EditorState): void {
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  setCursor({ line: line.number, column: head - line.from + 1 });
}

/** 焦点换到另一栏之后，把那一栏的光标读出来；那一栏空着就清掉。 */
export function reportFocused(): void {
  const id = currentMode();
  if (!id) return;
  const view = cachedView(id, focusPane(id));
  if (view) reportCursor(view.state);
  else setCursor(null);
}

export function clearCursor(): void {
  setCursor(null);
}

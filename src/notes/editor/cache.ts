import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

/** 笔记模式的编辑器缓存。
 *
 *  - 每个标签一份 `EditorState`：撤销栈、光标、折叠都跟着标签走。
 *  - 每个叶子一个 `EditorView`：切标签只 `setState`，不重建 DOM。
 *  - 模块级存放：切回博客再回来时，视图还在，用户看不到"重新加载"。
 *
 *  这里不做淘汰：叶子最多 4 个，标签上限 40，状态对象本身很小；
 *  真正占内存的是正文，而干净标签的正文只存在 CodeMirror 的 rope 里。
 */

const states = new Map<string, EditorState>();
const views = new Map<string, EditorView>();

export function stateOf(tabId: string): EditorState | null {
  return states.get(tabId) ?? null;
}

export function keepState(tabId: string, state: EditorState): void {
  states.set(tabId, state);
}

export function dropState(tabId: string): void {
  states.delete(tabId);
}

export function viewOf(leafId: string): EditorView | null {
  return views.get(leafId) ?? null;
}

export function keepView(leafId: string, view: EditorView): void {
  views.set(leafId, view);
}

export function dropView(leafId: string): void {
  const view = views.get(leafId);
  if (!view) return;
  views.delete(leafId);
  view.destroy();
}

export function clearViews(): void {
  for (const view of views.values()) view.destroy();
  views.clear();
  states.clear();
}

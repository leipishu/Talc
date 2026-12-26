import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { registerViewLookup } from "../../app/modes/view";
import { workspace } from "../store/workspace";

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
/** 已关闭标签的 id：关闭动作先于 `EditorSession.open/destroy` 的晚到回写执行，
 *  不给这些 id 保留状态，否则刚删掉的撤销栈又被写回缓存里。 */
const retired = new Set<string>();

export function stateOf(tabId: string): EditorState | null {
  return states.get(tabId) ?? null;
}

export function keepState(tabId: string, state: EditorState): void {
  if (retired.has(tabId)) return;
  states.set(tabId, state);
}

export function dropState(tabId: string): void {
  states.delete(tabId);
}

/** 标签关闭：删除缓存状态并挡住卸载/换篇生命周期晚到的 `keepState`。 */
export function retireState(tabId: string): void {
  retired.add(tabId);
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
  retired.clear();
}

/** 让 `activeView()` 也能看到笔记的视图：笔记的缓存按叶子存，不进全局那张表。
 *  叶子 id 必须读笔记自己的 `workspace.activeLeaf`——以前误读了
 *  `app/modes` 里的空壳会话（值恒为 `main` 或旧值），查询几乎总返回 null。
 *  注册一次即可，模块只在笔记模式挂载时加载。 */
registerViewLookup("notes", () => views.get(workspace.activeLeaf) ?? null);

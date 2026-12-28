import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { registerViewLookup } from "../../app/modes/view";
import { trimLru, touchLru } from "../../app/lru";
import { collectLeaves } from "../../layout/layoutTree";
import { workspace } from "../store/workspace";

/** 笔记模式的编辑器缓存。
 *
 *  - 每个标签一份 `EditorState`：撤销栈、光标、折叠都跟着标签走。
 *  - 每个叶子一个 `EditorView`：切标签只 `setState`，不重建 DOM。
 *  - 模块级存放：切回博客再回来时，视图还在，用户看不到"重新加载"。
 *
 *  状态按 LRU 限量保留：标签上限 40，每个 EditorState 都带着正文 rope 与撤销栈，
 *  全量常驻会随标签数线性涨内存。正文本身存在标签记录里，被淘汰的状态切回去时
 *  按正文重建（只是丢掉旧撤销历史）。当前活动标签的状态始终保留。
 */

const MAX_STATES = 12;
const RETIRED_LIMIT = 200;

const states = new Map<string, EditorState>();
const views = new Map<string, EditorView>();
/** 已关闭标签的 id：关闭动作先于 `EditorSession.open/destroy` 的晚到回写执行，
 *  不给这些 id 保留状态，否则刚删掉的撤销栈又被写回缓存里。 */
const retired = new Set<string>();

function activeTabId(): string | null {
  const leaf = collectLeaves(workspace.layout).find((item) => item.id === workspace.activeLeaf);
  return leaf?.active ?? null;
}

export function stateOf(tabId: string): EditorState | null {
  const state = states.get(tabId);
  if (!state) return null;
  touchLru(states, tabId, state);
  return state;
}

export function keepState(tabId: string, state: EditorState): void {
  if (retired.has(tabId)) return;
  touchLru(states, tabId, state);
  trimLru(states, MAX_STATES, activeTabId());
}

export function dropState(tabId: string): void {
  states.delete(tabId);
}

/** 标签关闭：删除缓存状态并挡住卸载/换篇生命周期晚到的 `keepState`。 */
export function retireState(tabId: string): void {
  retired.add(tabId);
  // 已关闭标签的 id 不再复用；只留最近一批，挡住晚到的 keepState 回写即可
  while (retired.size > RETIRED_LIMIT) {
    const oldest = retired.values().next().value;
    if (oldest === undefined) break;
    retired.delete(oldest);
  }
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

import { setPropsOpen, setSplitPropsOpen } from "../store";
import { samePath } from "../paths";
import { retargetTabs } from "./retarget";
import { forgetSnapshot } from "../snapshots";
import { savedSessionFields, savedTabFields } from "../saveBack";
import {
  MAX_LEAVES,
  collectLeaves,
  findLeaf,
  moveTabInTree,
  splitTabInTree,
  updateLeaf,
} from "../../layout/layoutTree";
import { immersive } from "../immersive";
import type { SplitSide } from "../../layout/layoutTree";
import { addTab, closePane, dropTab, setLayout, splitPane } from "./layout";
import { newLeafId } from "./migrate";
import {
  currentMode,
  docKey,
  focusPane,
  groupTabs,
  leafIds,
  paneTab,
  persist,
  projectLeaf,
  schedulePersist,
  sessions,
  setSessions,
  states,
  tabOf,
} from "./state";
import {
  MODE_IDS,
  type LeafId,
  type ModeId,
  type TabState,
  type ViewMode,
  type VirtualKind,
} from "./types";

/** 标签不是越多越好：持久化进 localStorage，留太多会把配额吃穿。 */
const MAX_TABS = 12;

/** 路径比较只看"是不是同一个文件"：Windows 上 `\` 与 `/` 都出现过，大小写也不敏感。 */
export { samePath } from "../paths";

/** 焦点换到某一栏。只影响"保存哪一篇"和键盘动作。 */
export function setFocusPane(id: ModeId, leafId: LeafId): void {
  if (focusPane(id) === leafId) return;
  if (!findLeaf(sessions[id].layout, leafId)) return;
  setSessions(id, "activeLeaf", leafId);
  projectLeaf(id, leafId);
  schedulePersist();
}

/** 选中某个标签：它属于哪一叶，焦点就跟到哪一叶。 */
export function activateTab(id: ModeId, tabId: string): void {
  const now = sessions[id];
  const tab = now.tabs.find((item) => item.id === tabId);
  if (!tab || !findLeaf(now.layout, tab.group)) return;
  setSessions(id, "activeLeaf", tab.group);
  setLayout(
    id,
    updateLeaf(now.layout, tab.group, (leaf) => ({ ...leaf, active: tabId })),
  );
  projectLeaf(id, tab.group);
  persist();
}

/** 超出上限时先丢最旧的、没有未保存修改的标签。
 *  布局树里的那份也要摘掉，否则关掉的标签会永远占着一格。 */
export function trim(id: ModeId, tabs: TabState[]): TabState[] {
  const next = [...tabs];
  while (next.length > MAX_TABS) {
    const victim = next.findIndex((item) => !item.dirty && item.id !== sessions[id].activeTab);
    if (victim < 0) break;
    const dead = next[victim];
    states.delete(docKey(id, dead.id));
    forgetSnapshot(dead.path);
    dropTab(id, dead.group, dead.id);
    next.splice(victim, 1);
  }
  return next;
}

/** 打开一篇文档：已经开着就切过去（不重复开），没开就放进指定窗格。 */
export function openDoc(path: string | null, content: string, leafId?: LeafId): void {
  const id = currentMode();
  if (!id) return;
  setPropsOpen(false);
  setSplitPropsOpen(false);

  const existing = path ? sessions[id].tabs.find((tab) => samePath(tab.path, path)) : undefined;
  if (existing) {
    activateTab(id, existing.id);
    return;
  }

  const asked = leafId && findLeaf(sessions[id].layout, leafId) ? leafId : null;
  const target = asked ?? focusPane(id);
  // 新标签继承会话上最近一次选的视图：换视图是"这一篇的偏好"，也是下一篇的起点
  const tab = tabOf(path, content, target, sessions[id].view);
  setSessions(id, "tabs", trim(id, [...sessions[id].tabs, tab]));
  addTab(id, target, tab.id);
  setSessions(id, "activeLeaf", target);
  projectLeaf(id, target);
  persist();
}

/** 打开虚拟标签：同一个 `(kind, key)` 只开一个，已存在就切过去。
 *
 *  虚拟标签没有磁盘正文（`path` 为 null，`text` 恒空），正文由
 *  `EditorSurface` 按 `kind` 分派给专用组件。`key` 用仓库根：
 *  换一个仓库就是另一份控制台。 */
export function openVirtual(kind: VirtualKind, key: string, side?: SplitSide): void {
  const id = currentMode();
  if (!id) return;

  const existing = sessions[id].tabs.find(
    (tab) => tab.virtual?.kind === kind && tab.virtual.key === key,
  );
  if (existing) {
    if (!findLeaf(sessions[id].layout, existing.group)) {
      // 窗格被关过，但标签记录还在：直接切过去是「点了没反应」，先收回当前窗格
      rehome(id, existing.id);
      return;
    }
    // 要并排、而它正好和别的标签挤在同一栏：搬出去，别只在同一格里换标签
    if (side && existing.group === focusPane(id)) {
      splitTab(id, existing.id, existing.group, side);
      return;
    }
    activateTab(id, existing.id);
    return;
  }

  setPropsOpen(false);
  setSplitPropsOpen(false);

  // 要并排看就新开一栏；分不出来（已经 4 叶）就退回当前窗格
  const fresh = newLeafId();
  const anchor = focusPane(id);
  const target = side && splitPane(id, anchor, side, fresh) ? fresh : anchor;

  const tab = { ...tabOf(null, "", target, sessions[id].view), virtual: { kind, key } };
  setSessions(id, "tabs", trim(id, [...sessions[id].tabs, tab]));
  addTab(id, target, tab.id);
  setSessions(id, "activeLeaf", target);
  projectLeaf(id, target);
  persist();
}

/** 把标签收进当前焦点窗格。布局里已经没有它原来那一栏时用。 */
function rehome(id: ModeId, tabId: string): void {
  const target = focusPane(id);
  setSessions(
    id,
    "tabs",
    sessions[id].tabs.map((tab) => (tab.id === tabId ? { ...tab, group: target } : tab)),
  );
  addTab(id, target, tabId);
  setSessions(id, "activeLeaf", target);
  setLayout(
    id,
    updateLeaf(sessions[id].layout, target, (leaf) => ({ ...leaf, active: tabId })),
  );
  projectLeaf(id, target);
  persist();
}

/** 非焦点栏里的输入：只改标签记录，不动会话投影。 */
export function setTabText(id: ModeId, tabId: string, text: string): void {
  const index = sessions[id].tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) return;
  const saved = sessions[id].tabs[index].saved;
  setSessions(id, "tabs", index, { text, dirty: text !== saved });
  schedulePersist();
}

/** 磁盘上的内容变了：替换那一篇的缓冲并重建它的编辑器状态（撤销栈作废）。 */
export function reloadDoc(path: string, content: string): void {
  const id = currentMode();
  if (!id) return;
  const tab = sessions[id].tabs.find((item) => samePath(item.path, path));
  if (!tab) return;

  states.delete(docKey(id, tab.id));
  setSessions(id, "tabs", (item) => samePath(item.path, path), {
    text: content,
    saved: content,
    dirty: false,
    external: false,
  });
  if (tab.id === sessions[id].activeTab) {
    setSessions(id, { text: content, saved: content, dirty: false, external: false });
  }
  setSessions(id, { reload: sessions[id].reload + 1, reloadTab: tab.id });
  persist();
}

export type CloseResult = "closed" | "dirty" | "missing";

/** 关标签。有未保存修改时拒绝关闭，由调用方提示用户先保存。
 *  关掉一栏的最后一个标签 = 收起那一栏（只剩一栏时留着空纸）。 */
export function closeTab(id: ModeId, tabId: string, force = false): CloseResult {
  const now = sessions[id];
  const tab = now.tabs.find((item) => item.id === tabId);
  if (!tab) return "missing";
  if (tab.dirty && !force) return "dirty";

  states.delete(docKey(id, tabId));
  // 标签关了就不再需要"上次保存前的正文"：留着会让整篇文本常驻内存
  forgetSnapshot(tab.path);
  setSessions(
    id,
    "tabs",
    now.tabs.filter((item) => item.id !== tabId),
  );
  dropTab(id, tab.group, tabId);

  const focus = focusPane(id);
  setSessions(id, "activeLeaf", focus);
  projectLeaf(id, focus);
  persist();
  return "closed";
}

export function closeActiveTab(force = false): CloseResult {
  const id = currentMode();
  if (!id) return "missing";
  const tabId = paneTab(id, focusPane(id));
  if (!tabId) return "missing";
  return closeTab(id, tabId, force);
}

/** 关掉一整栏（关窗格）。有一个没保存就整栏拒绝。
 *  标签逐个关掉时布局已经顺手收栏，所以这里只要保证"最后一栏不会被删空"。 */
export function closeGroup(id: ModeId, leafId: LeafId): CloseResult {
  const tabs = groupTabs(id, leafId);
  if (tabs.some((tab) => tab.dirty)) return "dirty";
  if (tabs.length === 0) {
    // 空窗格也要能关：只把布局里的这个叶子摘掉
    if (leafIds(id).length <= 1) return "missing";
    closePane(id, leafId);
    persist();
    return "closed";
  }

  for (const tab of tabs) closeTab(id, tab.id, true);
  persist();
  return "closed";
}

/** 拖动排序；拖到另一叶就换组。index 是目标叶内的插入位置。 */
export function moveTab(id: ModeId, tabId: string, leafId: LeafId, index: number): void {
  const moved = moveTabInTree(sessions[id].layout, tabId, leafId, index);
  if (!moved) return;

  setSessions(
    id,
    "tabs",
    sessions[id].tabs.map((tab) => (tab.id === tabId ? { ...tab, group: moved.leafId } : tab)),
  );
  setLayout(id, moved.layout);
  setSessions(id, "activeLeaf", moved.leafId);
  projectLeaf(id, moved.leafId);
  persist();
}

/** 拖动标签到某一叶的边缘：在那一侧开新窗格并把标签搬进去。
 *  同一栏只有这一篇时做不到（搬过去主栏就空了），只把焦点交给它。 */
export function splitTab(id: ModeId, tabId: string, leafId: LeafId, side: SplitSide): void {
  if (collectLeaves(sessions[id].layout).length >= (immersive() ? 2 : MAX_LEAVES)) {
    const tab = sessions[id].tabs.find((item) => item.id === tabId);
    if (tab) setFocusPane(id, tab.group);
    return;
  }
  const moved = splitTabInTree(sessions[id].layout, tabId, leafId, side, newLeafId());
  if (!moved) {
    const tab = sessions[id].tabs.find((item) => item.id === tabId);
    if (tab) setFocusPane(id, tab.group);
    return;
  }
  setSessions(
    id,
    "tabs",
    sessions[id].tabs.map((tab) => (tab.id === tabId ? { ...tab, group: moved.leafId } : tab)),
  );
  setLayout(id, moved.layout);
  setSessions(id, "activeLeaf", moved.leafId);
  projectLeaf(id, moved.leafId);
  persist();
}

/** 文件改名 / 删除之后同步标签上的路径。 */
export function retargetPath(from: string, to: string | null): void {
  for (const id of MODE_IDS) {
    const tabs = sessions[id].tabs;
    if (!tabs.some((tab) => samePath(tab.path, from))) continue;
    // 同一个文件可能因为历史原因存在多个标签（大小写 / 斜杠差异）：全部一起改
    const activeHit = tabs.some(
      (tab) => tab.id === sessions[id].activeTab && samePath(tab.path, from),
    );
    setSessions(id, "tabs", retargetTabs(tabs, from, to));
    if (activeHit) setSessions(id, { docPath: to });
  }
  persist();
}

/** 循环切标签：Ctrl+Tab / Ctrl+Shift+Tab，只在焦点栏那一组里转。 */
export function cycleTab(step: 1 | -1): void {
  const id = currentMode();
  if (!id) return;
  const leafId = focusPane(id);
  const list = groupTabs(id, leafId);
  if (list.length < 2) return;
  const current = paneTab(id, leafId);
  const index = list.findIndex((tab) => tab.id === current);
  const next = list[(index + step + list.length) % list.length];
  if (next) activateTab(id, next.id);
}

/** 视图模式是标签级状态：与笔记一致，切视图只影响当前这一篇。
 *  会话上的那一份留着当"下一篇的默认值"，新标签因此继承最近一次选择。 */
export function setTabView(id: ModeId, tabId: string, view: ViewMode): void {
  const index = sessions[id].tabs.findIndex((tab) => tab.id === tabId);
  if (index >= 0) setSessions(id, "tabs", index, "view", view);
  setSessions(id, "view", view);
  persist();
}

/** 顶栏的视图切换：一次改**所有**窗格。
 *
 *  分屏之后"当前这一栏"不再是用户心里那件事——顶栏改全部、栏内那组改自己，
 *  两条路径各自明确。没显示在窗格里的标签也一起改：它们迟早会被切出来，
 *  留着旧的一档会让"全部切到源码"变成半句话。
 *
 *  会话上的 `view` 同时更新，作为下一篇新标签的起点。 */
export function setViewAll(id: ModeId, view: ViewMode): void {
  setSessions(id, "view", view);
  setSessions(id, "tabs", (tabs: TabState[]) => tabs.map((tab) => ({ ...tab, view })));
  persist();
}

/** 光标按标签记：切回来落在原处，应用重启后也能恢复。 */
export function setTabCursor(id: ModeId, tabId: string, anchor: number, head: number): void {
  const index = sessions[id].tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) return;
  setSessions(id, "tabs", index, "cursor", { anchor, head });
  schedulePersist();
}

/** 副栏的滚动位置存在自己的标签记录里，切回来才回到原处。 */
export function setTabScroll(id: ModeId, tabId: string, scroll: number): void {
  const index = sessions[id].tabs.findIndex((tab) => tab.id === tabId);
  if (index >= 0) setSessions(id, "tabs", index, "scroll", scroll);
}

/** 存盘之后回填标签：只推进路径与已保存版本，正文用标签里的最新值重算脏标记。
 *  写盘 await 期间用户继续敲的字不能因为这次回写被回退。 */
export function setTabSaved(id: ModeId, tabId: string, next: { path: string; text: string }): void {
  const index = sessions[id].tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) return;
  const current = sessions[id].tabs[index];
  setSessions(id, "tabs", index, savedTabFields(current, next));
  if (tabId === sessions[id].activeTab) {
    const fields = savedSessionFields(next);
    setSessions(id, {
      ...fields,
      dirty: sessions[id].tabs[index].dirty,
    });
  }
  persist();
}

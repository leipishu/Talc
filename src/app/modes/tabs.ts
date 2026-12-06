import { setPropsOpen, setSplitPropsOpen } from "../store";
import {
  currentMode,
  docKey,
  focusPane,
  groupTabs,
  paneTab,
  persist,
  schedulePersist,
  sessions,
  setSessions,
  states,
  tabOf,
} from "./state";
import {
  MODE_IDS,
  type ModeId,
  type Pane,
  type SplitSide,
  type TabState,
  type ViewMode,
} from "./types";

/** 标签不是越多越好：持久化进 localStorage，留太多会把配额吃穿。 */
const MAX_TABS = 12;

/** 路径比较只看"是不是同一个文件"：Windows 上 `\` 与 `/` 都出现过。 */
function samePath(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  return a.replace(/\\/g, "/") === b.replace(/\\/g, "/");
}

/** 主栏那一篇进会话投影：面板、保存、状态栏都读它。 */
function loadProjection(id: ModeId, tabId: string): void {
  const tab = sessions[id].tabs.find((item) => item.id === tabId) ?? null;
  setSessions(id, {
    docPath: tab?.path ?? null,
    text: tab?.text ?? "",
    saved: tab?.saved ?? "",
    dirty: tab?.dirty ?? false,
    external: tab?.external ?? false,
    scroll: tab?.scroll ?? 0,
  });
}

/** 空窗格没有存在的意义：副栏空了就收起；主栏空了就把副栏整组提上来。
 *  顺便把两组各自的"选中项"修正到还存在的标签上。 */
function rebalance(id: ModeId): void {
  const now = sessions[id];
  const main = now.tabs.filter((tab) => tab.group === "main");
  const split = now.tabs.filter((tab) => tab.group === "split");

  if (split.length === 0) {
    if (now.splitOpen) {
      setSessions(id, { splitOpen: false, splitTab: "" });
      if (now.pane === "split") setSessions(id, "pane", "main");
    }
    if (main.length === 0) {
      if (now.activeTab !== "") {
        setSessions(id, "activeTab", "");
        loadProjection(id, "");
      }
    } else if (!main.some((tab) => tab.id === now.activeTab)) {
      setSessions(id, "activeTab", main[0].id);
      loadProjection(id, main[0].id);
    }
    return;
  }

  if (main.length > 0) {
    if (!split.some((tab) => tab.id === now.splitTab)) setSessions(id, "splitTab", split[0].id);
    if (!main.some((tab) => tab.id === now.activeTab)) {
      setSessions(id, "activeTab", main[0].id);
      loadProjection(id, main[0].id);
    }
    return;
  }

  // 主栏空了：副栏整组提上来，分屏自然消失
  const moved = now.tabs.map((tab) => ({ ...tab, group: "main" as const }));
  setSessions(id, "tabs", moved);
  const next = moved.find((tab) => tab.id === now.splitTab) ?? moved[0];
  setSessions(id, { activeTab: next.id, splitTab: "", splitOpen: false, pane: "main" });
  loadProjection(id, next.id);
}

/** 焦点换到某一栏。只影响"保存哪一篇"和键盘动作。 */
export function setFocusPane(id: ModeId, pane: Pane): void {
  if (pane === "split" && !sessions[id].splitOpen) return;
  if (sessions[id].pane !== pane) setSessions(id, "pane", pane);
}

/** 选中某个标签：它属于哪一组，焦点就跟到哪一组。 */
export function activateTab(id: ModeId, tabId: string): void {
  const tab = sessions[id].tabs.find((item) => item.id === tabId);
  if (!tab) return;
  if (tab.group === "split") {
    setSessions(id, { splitTab: tabId, pane: "split" });
  } else {
    setSessions(id, { activeTab: tabId, pane: "main" });
    loadProjection(id, tabId);
  }
  persist();
}

/** 超出上限时先丢最旧的、没有未保存修改的标签。 */
function trim(id: ModeId, tabs: TabState[]): TabState[] {
  const next = [...tabs];
  while (next.length > MAX_TABS) {
    const victim = next.findIndex((item) => !item.dirty && item.id !== sessions[id].activeTab);
    if (victim < 0) break;
    states.delete(docKey(id, next[victim].id));
    next.splice(victim, 1);
  }
  return next;
}

/** 打开一篇文档：已经开着就切过去（不重复开），没开就放进指定窗格。 */
export function openDoc(path: string | null, content: string, group?: Pane): void {
  const id = currentMode();
  if (!id) return;
  setPropsOpen(false);
  setSplitPropsOpen(false);

  const existing = path ? sessions[id].tabs.find((tab) => samePath(tab.path, path)) : undefined;
  if (existing) {
    activateTab(id, existing.id);
    return;
  }

  const target = group ?? focusPane(id);
  // 新标签继承会话上最近一次选的视图：换视图是"这一篇的偏好"，也是下一篇的起点
  const tab = tabOf(path, content, target, sessions[id].view);
  setSessions(id, "tabs", trim(id, [...sessions[id].tabs, tab]));
  if (target === "split") setSessions(id, "splitTab", tab.id);
  else {
    setSessions(id, "activeTab", tab.id);
    loadProjection(id, tab.id);
  }
  setSessions(id, "pane", target);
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
 *  关掉副栏最后一个标签 = 收起分屏；主栏空了就把副栏整组提上来。 */
export function closeTab(id: ModeId, tabId: string, force = false): CloseResult {
  const now = sessions[id];
  const tab = now.tabs.find((item) => item.id === tabId);
  if (!tab) return "missing";
  if (tab.dirty && !force) return "dirty";

  const siblings = now.tabs.filter((item) => item.group === tab.group);
  const at = siblings.findIndex((item) => item.id === tabId);
  states.delete(docKey(id, tabId));

  const rest = now.tabs.filter((item) => item.id !== tabId);
  setSessions(id, "tabs", rest);

  // 先在本组里挑个邻居顶上；组空了交给 rebalance 收窗格
  const left = rest.filter((item) => item.group === tab.group);
  if (left.length > 0) {
    const next = left[Math.min(at, left.length - 1)];
    if (tab.group === "split") {
      if (now.splitTab === tabId) setSessions(id, "splitTab", next.id);
    } else if (now.activeTab === tabId) {
      setSessions(id, "activeTab", next.id);
      loadProjection(id, next.id);
    }
  }

  rebalance(id);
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

/** 关掉一整组标签（关窗格）。有一个没保存就整组拒绝。 */
export function closeGroup(id: ModeId, pane: Pane): CloseResult {
  const tabs = groupTabs(id, pane);
  if (tabs.some((tab) => tab.dirty)) return "dirty";

  for (const tab of tabs) closeTab(id, tab.id, true);
  if (pane === "split") {
    setSessions(id, { splitOpen: false, splitTab: "", pane: "main" });
    persist();
    return "closed";
  }
  return tabs.length > 0 ? "closed" : "missing";
}

/** 拖到编辑区边缘：把标签搬进副栏那一组，形成分屏。
 *  已经在副栏里就只调整方向。 */
export function splitWith(id: ModeId, tabId: string, side: SplitSide): void {
  const now = sessions[id];
  const tab = now.tabs.find((item) => item.id === tabId);
  if (!tab) return;

  if (tab.group === "split") {
    setSessions(id, "splitSide", side);
    persist();
    return;
  }

  // 只有一篇时搬过去会把主栏搬空，rebalance 会再把它提回来，等于不动作
  setSessions(
    id,
    "tabs",
    now.tabs.map((item) => (item.id === tabId ? { ...item, group: "split" as const } : item)),
  );
  setSessions(id, { splitTab: tabId, splitOpen: true, splitSide: side, pane: "split" });

  rebalance(id);
  persist();
}

/** 切换分屏方向（拖副栏的标签到别的边缘时用）。 */
export function setSplitSide(id: ModeId, side: SplitSide): void {
  if (!sessions[id].splitOpen || sessions[id].splitSide === side) return;
  setSessions(id, "splitSide", side);
  persist();
}

/** 命令面板用：把当前这一篇分屏到指定方向。已经分屏就只换方向。
 *  只有一篇文章时做不到（另一栏会立刻因为"空窗格自动关闭"而消失），返回 false。 */
export function openSplit(id: ModeId, side: SplitSide): boolean {
  if (sessions[id].splitOpen) {
    setSessions(id, "splitSide", side);
    persist();
    return true;
  }
  const focused = paneTab(id, "main");
  if (!focused || groupTabs(id, "main").length < 2) return false;
  splitWith(id, focused, side);
  return true;
}

/** 拖动排序；拖到另一组就换组。index 是目标组内的插入位置。 */
export function moveTab(id: ModeId, tabId: string, group: Pane, index: number): void {
  const tabs = [...sessions[id].tabs];
  const from = tabs.findIndex((item) => item.id === tabId);
  if (from < 0) return;

  const [tab] = tabs.splice(from, 1);
  const moved = { ...tab, group };
  const anchor = tabs.filter((item) => item.group === group)[index];
  const at = anchor ? tabs.indexOf(anchor) : tabs.length;
  tabs.splice(at, 0, moved);
  setSessions(id, "tabs", tabs);

  if (tab.group !== group) {
    if (group === "split") setSessions(id, { splitTab: tabId, pane: "split" });
    else {
      setSessions(id, { activeTab: tabId, pane: "main" });
      loadProjection(id, tabId);
    }
  }
  rebalance(id);
  persist();
}

/** 文件改名 / 删除之后同步标签上的路径。 */
export function retargetPath(from: string, to: string | null): void {
  for (const id of MODE_IDS) {
    const index = sessions[id].tabs.findIndex((tab) => samePath(tab.path, from));
    if (index < 0) continue;
    setSessions(id, "tabs", index, "path", to);
    if (sessions[id].activeTab === sessions[id].tabs[index].id) setSessions(id, "docPath", to);
  }
  persist();
}

/** 循环切标签：Ctrl+Tab / Ctrl+Shift+Tab，只在焦点栏那一组里转。 */
export function cycleTab(step: 1 | -1): void {
  const id = currentMode();
  if (!id) return;
  const group = focusPane(id);
  const list = groupTabs(id, group);
  if (list.length < 2) return;
  const current = paneTab(id, group);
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

/** 存盘之后回填标签：路径、正文、已保存版本。两栏都走这里。 */
export function setTabSaved(id: ModeId, tabId: string, next: { path: string; text: string }): void {
  const index = sessions[id].tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) return;
  setSessions(id, "tabs", index, {
    path: next.path,
    text: next.text,
    saved: next.text,
    dirty: false,
    external: false,
  });
  if (tabId === sessions[id].activeTab) {
    setSessions(id, {
      docPath: next.path,
      text: next.text,
      saved: next.text,
      dirty: false,
      external: false,
    });
  }
  persist();
}

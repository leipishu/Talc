import { setPropsOpen, setSplitPropsOpen } from "../store";
import {
  currentMode,
  docKey,
  focusPane,
  paneTab,
  patch,
  persist,
  project,
  schedulePersist,
  sessions,
  setSessions,
  states,
  tabOf,
} from "./state";
import { MODE_IDS, type ModeId, type Pane, type SplitSide, type TabState } from "./types";

/** 标签不是越多越好：持久化进 localStorage，留太多会把配额吃穿。 */
const MAX_TABS = 12;

/** 把某个标签的内容装进会话投影。 */
function load(id: ModeId, tab: TabState): void {
  setSessions(id, {
    activeTab: tab.id,
    docPath: tab.path,
    text: tab.text,
    saved: tab.saved,
    dirty: tab.dirty,
    external: tab.external,
    scroll: tab.scroll,
  });
}

function has(id: ModeId, tabId: string): boolean {
  return sessions[id].tabs.some((tab) => tab.id === tabId);
}

/** 焦点换到某一栏。只影响"保存哪一篇"和键盘动作，不动主栏投影。 */
export function setFocusPane(id: ModeId, pane: Pane): void {
  if (pane === "split" && !sessions[id].splitTab) return;
  if (sessions[id].pane !== pane) setSessions(id, "pane", pane);
}

/** 切换标签：已经在某一栏里就只换焦点，否则换掉聚焦栏的文件。
 *  编辑器状态由 Editor 按 docKey 存取，所以撤销栈跟着标签走。 */
export function activateTab(id: ModeId, tabId: string): void {
  const now = sessions[id];
  if (!now.tabs.some((item) => item.id === tabId)) return;

  if (tabId === now.activeTab) {
    setFocusPane(id, "main");
    persist();
    return;
  }
  if (now.splitTab !== "" && tabId === now.splitTab) {
    setFocusPane(id, "split");
    persist();
    return;
  }

  const tab = now.tabs.find((item) => item.id === tabId);
  if (!tab) return;
  // 换掉聚焦栏里的文件
  if (now.pane === "split" && now.splitTab !== "") {
    setSessions(id, "splitTab", tabId);
    persist();
    return;
  }
  load(id, tab);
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

/** 打开一篇文档：已经开着就切过去，没开就新开一个标签。 */
export function openDoc(path: string | null, content: string): void {
  const id = currentMode();
  if (!id) return;
  setPropsOpen(false);
  setSplitPropsOpen(false);

  const existing = path ? sessions[id].tabs.find((tab) => tab.path === path) : null;
  if (existing) {
    activateTab(id, existing.id);
    return;
  }

  const tab = tabOf(path, content);
  setSessions(id, "tabs", trim(id, [...sessions[id].tabs, tab]));
  activateTab(id, tab.id);
}

/** 非焦点栏里的输入：只改标签记录，不动会话投影。 */
export function setTabText(id: ModeId, tabId: string, text: string): void {
  const index = sessions[id].tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) return;
  const saved = sessions[id].tabs[index].saved;
  setSessions(id, "tabs", index, { text, dirty: text !== saved });
  schedulePersist();
}

/** 磁盘上的内容变了：替换当前标签的内容并重建编辑器状态（撤销栈作废）。 */
export function reloadDoc(path: string, content: string): void {
  const id = currentMode();
  if (!id) return;
  states.delete(docKey(id));
  patch(id, {
    docPath: path,
    text: content,
    saved: content,
    dirty: false,
    external: false,
    reload: sessions[id].reload + 1,
  });
}

export type CloseResult = "closed" | "dirty" | "missing";

/** 关标签。有未保存修改时拒绝关闭，由调用方提示用户先保存。
 *  关掉分屏栏的文件等于收起分屏；主栏空了就把副栏提上来。 */
export function closeTab(id: ModeId, tabId: string, force = false): CloseResult {
  const now = sessions[id];
  const index = now.tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) return "missing";
  if (now.tabs[index].dirty && !force) return "dirty";

  states.delete(docKey(id, tabId));

  const rest = now.tabs.filter((tab) => tab.id !== tabId);
  let activeTab = now.activeTab === tabId ? "" : now.activeTab;
  let splitTab = now.splitTab === tabId ? "" : now.splitTab;

  if (activeTab === "" && rest.length > 0) {
    const fallback = splitTab || rest[Math.min(index, rest.length - 1)].id;
    activeTab = fallback;
    if (splitTab === fallback) splitTab = "";
  }

  setSessions(id, "tabs", rest);
  setSessions(id, { activeTab, splitTab });
  if (splitTab === "") setSessions(id, "pane", "main");

  const tab = rest.find((item) => item.id === activeTab);
  if (tab) load(id, tab);
  else setSessions(id, { activeTab: "", ...project(null) });
  persist();
  return "closed";
}

export function closeActiveTab(force = false): CloseResult {
  const id = currentMode();
  if (!id) return "missing";
  // 关的是焦点栏那一篇，而不是永远关主栏
  const tabId = paneTab(id, focusPane(id));
  if (!tabId) return "missing";
  return closeTab(id, tabId, force);
}

/** 拖到编辑区边缘：把标签放进副栏，形成分屏。
 *  拖的正好是主栏自己的文件时，主栏换一篇顶上，被拖的那篇进副栏。 */
export function splitWith(id: ModeId, tabId: string, side: SplitSide): void {
  const now = sessions[id];
  if (!has(id, tabId)) return;

  let activeTab = now.activeTab;
  if (tabId === activeTab) {
    // 拖的是主栏自己那一篇：取相邻的标签顶上，比"列表第一篇"更符合直觉
    const at = now.tabs.findIndex((tab) => tab.id === tabId);
    const other = now.tabs[at + 1] ?? now.tabs[at - 1];
    // 只有一篇文档时没法跟自己分屏
    if (!other) return;
    activeTab = other.id;
  }

  // 上下分屏给一个不占满屏的高度
  const size = side === "bottom" ? Math.min(now.splitSize, 320) : now.splitSize;
  setSessions(id, { activeTab, splitTab: tabId, splitSide: side, splitSize: size });
  const tab = now.tabs.find((item) => item.id === activeTab);
  if (tab) load(id, tab);
  persist();
}

/** 收起分屏：副栏的标签回到普通标签列表，焦点回到主栏。 */
export function closeSplit(id: ModeId): void {
  if (!sessions[id].splitTab) return;
  setSessions(id, "splitTab", "");
  if (sessions[id].pane === "split") setSessions(id, "pane", "main");
  persist();
}

/** 拖动排序：toIndex 是"插到原数组的第几个位置之前"。 */
export function moveTab(id: ModeId, tabId: string, toIndex: number): void {
  const tabs = [...sessions[id].tabs];
  const from = tabs.findIndex((tab) => tab.id === tabId);
  if (from < 0) return;
  const [tab] = tabs.splice(from, 1);
  const target = Math.max(0, Math.min(toIndex > from ? toIndex - 1 : toIndex, tabs.length));
  tabs.splice(target, 0, tab);
  setSessions(id, "tabs", tabs);
  persist();
}

/** 副栏的滚动位置存在自己的标签记录里，切回来才回到原处。 */
export function setTabScroll(id: ModeId, tabId: string, scroll: number): void {
  const index = sessions[id].tabs.findIndex((tab) => tab.id === tabId);
  if (index >= 0) setSessions(id, "tabs", index, "scroll", scroll);
}

/** 存盘之后回填标签：路径、正文、已保存版本。副栏那一篇也走这里。 */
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

/** 文件改名 / 删除之后同步标签上的路径。 */
export function retargetPath(from: string, to: string | null): void {
  for (const id of MODE_IDS) {
    const index = sessions[id].tabs.findIndex((tab) => tab.path === from);
    if (index < 0) continue;
    setSessions(id, "tabs", index, "path", to);
    if (sessions[id].activeTab === sessions[id].tabs[index].id) setSessions(id, "docPath", to);
  }
  persist();
}

/** 循环切标签：Ctrl+Tab / Ctrl+Shift+Tab。 */
export function cycleTab(step: 1 | -1): void {
  const id = currentMode();
  if (!id) return;
  const tabs = sessions[id].tabs;
  if (tabs.length < 2) return;
  const index = tabs.findIndex((tab) => tab.id === sessions[id].activeTab);
  const next = tabs[(index + step + tabs.length) % tabs.length];
  if (next) activateTab(id, next.id);
}

export function tabName(tab: TabState): string {
  if (!tab.path) return "未命名.md";
  const parts = tab.path.split(/[\\/]/);
  return parts[parts.length - 1] || tab.path;
}

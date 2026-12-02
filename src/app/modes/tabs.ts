import { setPropsOpen } from "../store";
import {
  currentMode,
  docKey,
  patch,
  persist,
  project,
  sessions,
  setSessions,
  states,
  syncActiveTab,
  tabOf,
} from "./state";
import { MODE_IDS, type ModeId, type TabState } from "./types";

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

/** 切换标签：先把当前标签的改动落回记录，再换投影。
 *  编辑器状态由 Editor 按 docKey 存取，所以撤销栈跟着标签走。 */
export function activateTab(id: ModeId, tabId: string): void {
  if (sessions[id].activeTab === tabId) return;
  syncActiveTab(id);
  const tab = sessions[id].tabs.find((item) => item.id === tabId);
  if (!tab) return;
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

  const existing = path ? sessions[id].tabs.find((tab) => tab.path === path) : null;
  if (existing) {
    activateTab(id, existing.id);
    return;
  }

  syncActiveTab(id);
  const tab = tabOf(path, content);
  setSessions(id, "tabs", trim(id, [...sessions[id].tabs, tab]));
  load(id, tab);
  persist();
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

/** 关标签。有未保存修改时拒绝关闭，由调用方提示用户先保存。 */
export function closeTab(id: ModeId, tabId: string, force = false): CloseResult {
  const tabs = sessions[id].tabs;
  const index = tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) return "missing";
  if (tabs[index].dirty && !force) return "dirty";

  const wasActive = sessions[id].activeTab === tabId;
  if (wasActive) syncActiveTab(id);

  states.delete(docKey(id, tabId));
  const rest = tabs.filter((tab) => tab.id !== tabId);
  setSessions(id, "tabs", rest);

  if (!wasActive) {
    persist();
    return "closed";
  }

  const next = rest[Math.min(index, rest.length - 1)];
  if (next) load(id, next);
  else setSessions(id, { activeTab: "", ...project(null) });
  persist();
  return "closed";
}

export function closeActiveTab(force = false): CloseResult {
  const id = currentMode();
  if (!id) return "missing";
  return closeTab(id, sessions[id].activeTab, force);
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

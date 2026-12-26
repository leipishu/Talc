import { schedulePersist, sessions, setSessions } from "./state";
import type { ModeId, ModeSession, TabState } from "./types";

/** 按标签 id 更新字段，并同步到会话投影（仅当这一标签是当前投影标签）。
 *  后台标签的磁盘变化、冲突标记、保存状态都走这里，不能误改其他标签的投影。 */
export function patchTabFields(id: ModeId, tabId: string, next: Partial<TabState>): void {
  const index = sessions[id].tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) return;
  setSessions(id, "tabs", index, next);
  if (sessions[id].activeTab === tabId) {
    const sync: Partial<ModeSession> = {};
    if (next.text !== undefined) sync.text = next.text;
    if (next.saved !== undefined) sync.saved = next.saved;
    if (next.dirty !== undefined) sync.dirty = next.dirty;
    if (next.external !== undefined) sync.external = next.external;
    if (next.path !== undefined) sync.docPath = next.path;
    if (next.scroll !== undefined) sync.scroll = next.scroll;
    setSessions(id, sync);
  }
  schedulePersist();
}

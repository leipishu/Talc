import {
  setCloseRequest,
  splitCloseTargets,
  type CloseRequest,
  type CloseTarget,
} from "./closeAsk";
import { saveFile } from "./document";
import { groupTabs, sessions } from "./modes/store";
import { closeGroup, closeTab } from "./modes/tabs";
import type { LeafId, ModeId } from "./modes/types";

export { closeRequest } from "./closeAsk";

function liveTargets(mode: ModeId, tabIds: string[]): CloseTarget[] {
  const wanted = new Set(tabIds);
  return sessions[mode].tabs
    .filter((tab) => wanted.has(tab.id))
    .map((tab) => ({ id: tab.id, dirty: tab.dirty }));
}

/** 请求关闭一组标签：干净的直接关；有脏标签时弹确认框，由用户决定保存还是放弃。 */
export function requestClose(mode: ModeId, tabIds: string[]): void {
  const { closeNow, confirm } = splitCloseTargets(liveTargets(mode, tabIds), tabIds);
  for (const id of closeNow) closeTab(mode, id, true);
  if (confirm.length === 0) return;
  setCloseRequest({ mode, tabIds: confirm, batch: confirm.length > 1 });
}

/** 请求关闭一整栏（关窗格）：空栏直接收掉；有脏标签时把该栏的脏标签交给确认框。 */
export function requestCloseGroup(mode: ModeId, leafId: LeafId): void {
  const tabs = groupTabs(mode, leafId);
  if (tabs.length === 0) {
    closeGroup(mode, leafId);
    return;
  }
  requestClose(
    mode,
    tabs.map((tab) => tab.id),
  );
}

/** 保存并关闭：逐篇写盘，成功的关闭；保存取消、冲突或失败的那篇留在原地。
 *  未命名文档走 `saveFile` 的另存为流程，用户取消就不关。 */
export async function saveAndClose(request: CloseRequest): Promise<void> {
  setCloseRequest(null);
  for (const tabId of request.tabIds) {
    await saveFile({ modeId: request.mode, tabId });
    const tab = sessions[request.mode].tabs.find((item) => item.id === tabId);
    if (tab && !tab.dirty) closeTab(request.mode, tabId, true);
  }
}

/** 不保存直接关闭（force 关掉脏标签）。 */
export function discardAndClose(request: CloseRequest): void {
  setCloseRequest(null);
  for (const tabId of request.tabIds) closeTab(request.mode, tabId, true);
}

export function cancelClose(): void {
  setCloseRequest(null);
}

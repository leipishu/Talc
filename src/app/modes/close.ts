import { groupTabs, sessions } from "./state";
import { closeTab } from "./tabs";
import type { CloseResult } from "./tabs";
import type { ModeId, TabState } from "./types";

/** 批量关闭的公共部分：有一篇没保存就整批拒绝，不留下关一半的标签条。
 *  与"关窗格"的取舍一致——宁可不动，也不悄悄丢掉别人的字。 */
function closeBatch(id: ModeId, victims: TabState[]): CloseResult {
  if (victims.length === 0) return "missing";
  if (victims.some((tab) => tab.dirty)) return "dirty";
  for (const tab of victims) closeTab(id, tab.id, true);
  return "closed";
}

/** 关掉同组的其它标签（标签右键菜单）。 */
export function closeOthers(id: ModeId, tabId: string): CloseResult {
  const tab = sessions[id].tabs.find((item) => item.id === tabId);
  if (!tab) return "missing";
  return closeBatch(
    id,
    groupTabs(id, tab.group).filter((item) => item.id !== tabId),
  );
}

/** 关掉同组里排在它右边的标签（标签右键菜单）。 */
export function closeRight(id: ModeId, tabId: string): CloseResult {
  const tab = sessions[id].tabs.find((item) => item.id === tabId);
  if (!tab) return "missing";
  const list = groupTabs(id, tab.group);
  const at = list.findIndex((item) => item.id === tabId);
  return closeBatch(id, at < 0 ? [] : list.slice(at + 1));
}

import { groupTabs, paneTab, persist, sessions, setSessions, tabOf } from "./state";
import { activateTab, rebalance, samePath, trim } from "./tabs";
import type { ModeId, SplitSide } from "./types";

/** 分屏：副栏怎么出现、朝哪边、关掉之后主栏怎么收回来。
 *
 *  从 tabs.ts 拆出来是为了守住 300 行的单文件预算，也因为这组逻辑问的是
 *  "窗格怎么排"而不是"标签怎么存"。两边共用的只有 rebalance / trim / samePath。 */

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

/** 从侧栏拖一篇还没打开的文章进来：直接开在副栏里，不搬动主栏的任何东西。
 *
 *  和 `splitWith` 的区别：那个是"把已有的标签挪到副栏"，要求主栏还剩至少一篇
 *  （否则主栏被搬空，rebalance 会立刻把它提回来）；这个是把新的一篇直接放进
 *  副栏，主栏只有一篇也能分屏。 */
export function openInSplit(id: ModeId, path: string, content: string, side: SplitSide): void {
  const existing = sessions[id].tabs.find((tab) => samePath(tab.path, path));
  if (existing) {
    // 已经开着：走原来那条路——副栏里的只换方向，主栏里的挪过去
    if (existing.group === "split") {
      setSplitSide(id, side);
      activateTab(id, existing.id);
      return;
    }
    splitWith(id, existing.id, side);
    return;
  }

  const tab = tabOf(path, content, "split", sessions[id].view);
  setSessions(id, "tabs", trim(id, [...sessions[id].tabs, tab]));
  setSessions(id, { splitOpen: true, splitSide: side, splitTab: tab.id, pane: "split" });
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

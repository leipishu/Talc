import type { SplitSide } from "../../layout/layoutTree";
import { addTab, splitPane } from "./layout";
import { newLeafId } from "./migrate";
import { persist, projectLeaf, sessions, setSessions, tabOf } from "./state";
import { openDoc, samePath, splitTab, trim } from "./tabs";
import type { LeafId, ModeId } from "./types";

/** 分屏：把标签搬到目标叶子的某一侧。
 *
 *  从 tabs.ts 拆出来是为了守住单文件预算，也因为这组逻辑问的是"窗格怎么排"
 *  而不是"标签怎么存"。共用的是 splitTab / trim / samePath。 */

/** 拖到编辑区边缘：把标签搬进新开的窗格；同一栏只有这一篇时只把焦点交给它。 */
export function splitWith(id: ModeId, tabId: string, leafId: LeafId, side: SplitSide): void {
  splitTab(id, tabId, leafId, side);
}

/** 从侧栏拖一篇还没打开的文章进来：直接开在目标叶子的那一侧。
 *  叶子数到上限（4 叶）时退回"开在这一栏"，不丢用户手上的那篇。 */
export function openInSplit(
  id: ModeId,
  path: string,
  content: string,
  leafId: LeafId,
  side: SplitSide,
): void {
  const existing = sessions[id].tabs.find((tab) => samePath(tab.path, path));
  if (existing) {
    splitTab(id, existing.id, leafId, side);
    return;
  }

  const fresh = newLeafId();
  if (!splitPane(id, leafId, side, fresh)) {
    openDoc(path, content, leafId);
    return;
  }

  const tab = tabOf(path, content, fresh, sessions[id].view);
  setSessions(id, "tabs", trim(id, [...sessions[id].tabs, tab]));
  addTab(id, fresh, tab.id);
  setSessions(id, "activeLeaf", fresh);
  projectLeaf(id, fresh);
  persist();
}

import {
  cloneTree,
  collectLeaves,
  findLeaf,
  normalize,
  removeLeaf,
  setRatio,
  splitLeaf,
  updateLeaf,
} from "../../layout/layoutTree";
import type { LayoutNode, SplitSide } from "../../layout/layoutTree";
import { pruneEmptyLeaves } from "./migrate";
import { dropView } from "./view";
import { projectLeaf, schedulePersist, sessions, setSessions } from "./state";
import type { LeafId, ModeId } from "./types";

/** 整棵布局树一次性写回。
 *
 *  写回前必须克隆成一批全新的对象。Solid 的 store 用对象身份缓存代理，把树里的
 *  节点搬到新位置（分屏就是"把目标叶子塞进新的 split"）时，旧代理的 $NODE 仍指在
 *  原路径上，于是读到的是新值——`split.first` 会解析成 split 自己，findLeaf 无限递归。
 *  叶子最多 4 个，整棵复制一遍比排查这类自我引用便宜得多。 */
export function setLayout(id: ModeId, next: LayoutNode): void {
  setSessions(id, "layout", cloneTree(next));
  schedulePersist();
}

/** 当前焦点叶：记下来的那个被删掉之后退回第一叶。 */
export function focusId(id: ModeId): LeafId {
  const leaves = collectLeaves(sessions[id].layout);
  const saved = sessions[id].activeLeaf;
  return leaves.some((leaf) => leaf.id === saved) ? saved : (leaves[0]?.id ?? "main");
}

/** 焦点换到某一叶：投影（属性条、保存目标）跟着那一叶走。 */
export function focusLeaf(id: ModeId, leafId: LeafId): void {
  if (focusId(id) === leafId) return;
  if (!findLeaf(sessions[id].layout, leafId)) return;
  setSessions(id, "activeLeaf", leafId);
  projectLeaf(id, leafId);
  schedulePersist();
}

/** 在某一叶的一侧开一个空窗格，返回新叶子 id（到上限时返回 null）。 */
export function splitPane(
  id: ModeId,
  leafId: LeafId,
  side: SplitSide,
  fresh: string,
): LeafId | null {
  const before = collectLeaves(sessions[id].layout).length;
  const next = splitLeaf(sessions[id].layout, leafId, side, fresh);
  if (collectLeaves(next).length === before) return null;
  setLayout(id, next);
  focusLeaf(id, fresh);
  return fresh;
}

/** 关掉一整栏（空窗格也算）：布局里摘掉这个叶子，焦点交给第一叶。 */
export function closePane(id: ModeId, leafId: LeafId): void {
  if (collectLeaves(sessions[id].layout).length <= 1) return;
  const next = normalize(removeLeaf(sessions[id].layout, leafId));
  if (!next) return;
  setLayout(id, next);
  const focus = focusId(id);
  setSessions(id, "activeLeaf", focus);
  projectLeaf(id, focus);
}

/** 拖动分隔条：只改比例，不重建任何子树。 */
export function resizeSplit(id: ModeId, splitId: string, ratio: number): void {
  setLayout(id, setRatio(sessions[id].layout, splitId, ratio));
}

/** 把一个标签追加到某一叶的末尾，并让它成为该叶的选中项。 */
export function addTab(id: ModeId, leafId: LeafId, tabId: string): void {
  const layout = updateLeaf(sessions[id].layout, leafId, (leaf) => ({
    ...leaf,
    tabs: [...leaf.tabs, tabId],
    active: tabId,
  }));
  setLayout(id, layout);
}

/** 从某一叶摘掉一个标签，选中项落到邻居上；空叶子（多于一个时）顺手收掉。 */
export function dropTab(id: ModeId, leafId: LeafId, tabId: string): void {
  const leaf = findLeaf(sessions[id].layout, leafId);
  if (!leaf) return;
  const at = leaf.tabs.indexOf(tabId);
  const layout = updateLeaf(sessions[id].layout, leafId, (item) => {
    const tabs = item.tabs.filter((tab) => tab !== tabId);
    const next = tabs[Math.min(Math.max(at, 0), tabs.length - 1)] ?? null;
    return { ...item, tabs, active: item.active === tabId ? next : item.active };
  });
  const next = pruneEmptyLeaves(layout);
  setLayout(id, next);
  // 这一叶被收掉了：顺手把它的编辑器实例从缓存里摘掉
  if (!findLeaf(next, leafId)) dropView(id, leafId);
}

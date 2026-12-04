import {
  collectLeaves,
  createLeaf,
  findLeaf,
  neighborOf,
  normalize,
  removeLeaf,
  setRatio,
  splitLeaf,
} from "../layout/layoutTree";
import type { SplitSide } from "../layout/layoutTree";
import { dropView } from "../editor/cache";
import { newId, schedulePersist, setWorkspace, workspace } from "./workspace";

/** 把焦点所在的叶子一分为二。达到 4 个叶子或目标不存在时返回 false。 */
export function splitActive(side: SplitSide): boolean {
  const leaf = findLeaf(workspace.layout, workspace.activeLeaf);
  const target = leaf ?? collectLeaves(workspace.layout)[0];
  if (!target) return false;

  const id = newId("leaf");
  const next = splitLeaf(workspace.layout, target.id, side, id);
  if (next === workspace.layout) return false;

  setWorkspace("layout", next);
  setWorkspace("activeLeaf", id);
  schedulePersist();
  return true;
}

/** 关闭整栏：它的标签一并移除，焦点交给几何上最近的邻居。 */
export function closeLeaf(leafId: string): void {
  const leaves = collectLeaves(workspace.layout);
  if (leaves.length <= 1) return;

  const target = findLeaf(workspace.layout, leafId);
  if (!target) return;

  const fallback =
    neighborOf(workspace.layout, leafId, "right") ??
    neighborOf(workspace.layout, leafId, "left") ??
    neighborOf(workspace.layout, leafId, "down") ??
    neighborOf(workspace.layout, leafId, "up");

  const pruned = removeLeaf(workspace.layout, leafId);
  const layout = normalize(pruned) ?? createLeaf(newId("leaf"));

  const tabs = { ...workspace.tabs };
  for (const id of target.tabs) delete tabs[id];
  setWorkspace("tabs", tabs);
  setWorkspace("layout", layout);
  if (workspace.activeLeaf === leafId) {
    const rest = collectLeaves(layout);
    setWorkspace("activeLeaf", fallback ?? rest[0]?.id ?? "");
  }

  dropView(leafId);
  schedulePersist();
}

export function resizeSplit(splitId: string, ratio: number): void {
  setWorkspace("layout", setRatio(workspace.layout, splitId, ratio));
  schedulePersist();
}

export function focusLeaf(leafId: string): void {
  if (workspace.activeLeaf === leafId) return;
  setWorkspace("activeLeaf", leafId);
  schedulePersist();
}

export function leafCount(): number {
  return collectLeaves(workspace.layout).length;
}

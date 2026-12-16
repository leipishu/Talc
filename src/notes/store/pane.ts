import {
  MAX_LEAVES,
  collectLeaves,
  createLeaf,
  findLeaf,
  neighborOf,
  normalize,
  removeLeaf,
  setRatio,
  splitLeaf,
} from "../../layout/layoutTree";
import type { SplitSide } from "../../layout/layoutTree";
import { immersive } from "../../app/immersive";
import { dropView } from "../editor/cache";
import { dropTabs, newId, schedulePersist, setLayout, setWorkspace, workspace } from "./workspace";

/** 把焦点所在的叶子一分为二，返回新叶子的 id（失败为 null）。
 *  调用方拿到 id 才能把"要打开的那一篇"放进新窗格。
 *
 *  目前没有 UI 入口：按钮式分屏已经被拿掉，等"拖动分屏"（照博客那套拖到边缘再松手）
 *  做好之后再接回来。布局树与这个函数都保留，不需要重写。 */
export function splitActive(side: SplitSide): string | null {
  const leaf = findLeaf(workspace.layout, workspace.activeLeaf);
  const target = leaf ?? collectLeaves(workspace.layout)[0];
  if (!target) return null;

  const id = newId("leaf");
  const next = splitLeaf(workspace.layout, target.id, side, id, immersive() ? 2 : MAX_LEAVES);
  if (next === workspace.layout) return null;

  setLayout(next);
  setWorkspace("activeLeaf", id);
  schedulePersist();
  return id;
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

  dropTabs(target.tabs);
  setLayout(layout);
  if (workspace.activeLeaf === leafId) {
    const rest = collectLeaves(layout);
    setWorkspace("activeLeaf", fallback ?? rest[0]?.id ?? "");
  }

  dropView(leafId);
  schedulePersist();
}

export function resizeSplit(splitId: string, ratio: number): void {
  setLayout(setRatio(workspace.layout, splitId, ratio));
  schedulePersist();
}

export function focusLeaf(leafId: string): void {
  if (workspace.activeLeaf === leafId) return;
  setWorkspace("activeLeaf", leafId);
  schedulePersist();
}

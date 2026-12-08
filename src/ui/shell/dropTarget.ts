import { createSignal } from "solid-js";
import type { SplitSide } from "../../layout/layoutTree";
import { zoneAt } from "../../layout/dropZones";
import type { Box, DropZone } from "../../layout/dropZones";
import type { LeafId } from "../../app/modes/types";

/** 拖动期间的唯一落点状态：条上插入、移入某栏、在某栏一侧分屏、或者"看着能落但落不了"。
 *
 *  以前是三个信号（dropIndex / dropPane / dropSplit）各写各的，渲染与结算分别读，
 *  很容易出现"高亮的是 A、松手执行的是 B"。合成一个联合类型之后，画出来的就是
 *  要执行的那个。 */
export type DropTarget =
  | { kind: "insert"; leafId: LeafId; index: number }
  | { kind: "into"; leafId: LeafId }
  | { kind: "split"; leafId: LeafId; side: SplitSide }
  | { kind: "blocked"; leafId: LeafId; zone: DropZone; reason: BlockReason };

export type BlockReason = "max-leaves" | "single-tab";

export const [dropTarget, setDropTarget] = createSignal<DropTarget | null>(null);

export function clearDropTarget(): void {
  setDropTarget(null);
}

export interface DropContext {
  /** 被拖标签所在的叶子；从侧栏拖文章时为 null */
  sourceLeaf: LeafId | null;
  /** 现有叶子数与上限 */
  leaves: number;
  maxLeaves: number;
  /** 目标叶子里有几篇标签 */
  tabsIn: (leafId: LeafId) => number;
}

/** 把"落在哪一叶的哪个区"翻成要执行的动作。
 *
 *  - 中心：移入这一栏；拖的是这一栏自己的标签则没有意义，返回 null（不画高亮）。
 *  - 边缘：分屏。到 4 叶上限、或者这一栏只剩被拖的那一篇（搬走就空了）时，
 *    返回 blocked——照样画出来，但置灰并写原因，不再静默失败。 */
export function resolveDrop(leafId: LeafId, zone: DropZone, ctx: DropContext): DropTarget | null {
  if (zone === "center") {
    return ctx.sourceLeaf === leafId ? null : { kind: "into", leafId };
  }
  if (ctx.leaves >= ctx.maxLeaves) {
    return { kind: "blocked", leafId, zone, reason: "max-leaves" };
  }
  if (ctx.sourceLeaf === leafId && ctx.tabsIn(leafId) <= 1) {
    return { kind: "blocked", leafId, zone, reason: "single-tab" };
  }
  return { kind: "split", leafId, side: zone };
}

/** 指针下的窗格。`selector` 让博客（.paper）与笔记（.nleaf）各用自己的容器类；
 *  叶子 id 两个模式分别写在 `data-leaf-id` 与 `data-leaf` 上。 */
export function leafAt(
  x: number,
  y: number,
  selector: string,
): { leafId: LeafId; box: Box } | null {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const host = el?.closest<HTMLElement>(selector);
  if (!host) return null;
  const leafId = host.dataset.leafId ?? host.dataset.leaf;
  if (!leafId) return null;
  return { leafId, box: host.getBoundingClientRect() };
}

/** 指针在某条标签条上（只看条本身 + 少量容差，不再有 20px 隐形带）。 */
export function stripAt(x: number, y: number, selector: string, grab = 4): HTMLElement | null {
  for (const strip of document.querySelectorAll<HTMLElement>(selector)) {
    const box = strip.getBoundingClientRect();
    if (x < box.left || x > box.right) continue;
    if (y < box.top || y > box.bottom + grab) continue;
    return strip;
  }
  return null;
}

/** 落点所在的区（用于画高亮）：只有 split / blocked 需要。 */
export function zoneOfTarget(target: DropTarget | null): DropZone | null {
  if (!target) return null;
  if (target.kind === "split") return target.side;
  if (target.kind === "blocked") return target.zone;
  return "center";
}

/** 某一叶该不该盖落点覆盖层：条上的插入只画插入竖线，不画五分区。 */
export function overlayFor(leafId: LeafId): DropTarget | null {
  const target = dropTarget();
  if (!target || target.kind === "insert") return null;
  return target.leafId === leafId ? target : null;
}

export { zoneAt };

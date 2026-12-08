import { collectLeaves, isLeaf, normalize, removeLeaf } from "../../layout/layoutTree";
import type { LayoutNode, SplitSide } from "../../layout/layoutTree";

/** 老会话的两栏结构：`splitOpen` 决定有没有副栏，`splitSide` 决定方向。
 *  标签的 `group` 当年就是 "main" / "split"，迁移后正好可以当叶子 id 用。 */
export interface LegacySplit {
  splitOpen?: boolean;
  splitSide?: SplitSide;
  splitSize?: number;
}

const SIDES: SplitSide[] = ["left", "right", "top", "bottom"];

/** 把老结构折成布局树：副栏开着就造一个分屏，否则只有主栏。
 *  比例取 0.5：老结构存的是像素宽/高，换不回比例，取中点最不容易撞到夹紧边界。 */
export function layoutFromLegacy(legacy: LegacySplit): LayoutNode {
  const side = SIDES.includes(legacy.splitSide as SplitSide)
    ? (legacy.splitSide as SplitSide)
    : "right";
  const base: LayoutNode = { kind: "leaf", id: "main", tabs: [], active: null };
  if (!legacy.splitOpen) return base;
  const before = side === "left" || side === "top";
  return {
    kind: "split",
    id: "split-split",
    dir: side === "left" || side === "right" ? "row" : "col",
    ratio: 0.5,
    first: before ? { kind: "leaf", id: "split", tabs: [], active: null } : base,
    second: before ? base : { kind: "leaf", id: "split", tabs: [], active: null },
  };
}

/** 读回来的树要重新验一遍：localStorage 里的东西可能是旧版本、被手改过、
 *  或者写到一半断了。形状不对就整棵丢掉，退回单栏——半棵坏树比没有更糟。 */
export function readLayout(raw: unknown): LayoutNode | null {
  if (!raw || typeof raw !== "object") return null;
  const node = raw as Record<string, unknown>;
  if (node.kind === "leaf") {
    if (typeof node.id !== "string" || !node.id) return null;
    const tabs = Array.isArray(node.tabs)
      ? node.tabs.filter((id): id is string => typeof id === "string")
      : [];
    const active = typeof node.active === "string" ? node.active : null;
    return { kind: "leaf", id: node.id, tabs, active };
  }
  if (node.kind === "split") {
    if (typeof node.id !== "string" || !node.id) return null;
    const dir = node.dir === "col" ? "col" : "row";
    const ratio = typeof node.ratio === "number" ? node.ratio : 0.5;
    const first = readLayout(node.first);
    const second = readLayout(node.second);
    if (!first || !second) return null;
    return normalize({ kind: "split", id: node.id, dir, ratio, first, second });
  }
  return null;
}

/** 只留非空叶子；整棵树都空时保留一个，避免把"唯一的窗格"也删掉。 */
export function pruneEmptyLeaves(node: LayoutNode): LayoutNode {
  let next: LayoutNode = node;
  for (const leaf of collectLeaves(node)) {
    if (collectLeaves(next).length <= 1) break;
    if (leaf.tabs.length > 0) continue;
    next = normalize(removeLeaf(next, leaf.id)) ?? next;
  }
  return next;
}

/** 布局树只增不减地复制一遍，用于"把树写回 store 之前"（见 `setLayout`）。 */
export function cloneTree(node: LayoutNode): LayoutNode {
  if (isLeaf(node)) {
    return { kind: "leaf", id: node.id, tabs: [...node.tabs], active: node.active };
  }
  return {
    kind: "split",
    id: node.id,
    dir: node.dir,
    ratio: node.ratio,
    first: cloneTree(node.first),
    second: cloneTree(node.second),
  };
}

/** 新建分屏用的叶子 id：`leaf-<时间>`，与标签 id 不冲突。 */
export function newLeafId(): string {
  return `leaf-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

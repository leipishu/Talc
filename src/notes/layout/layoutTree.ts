/** 布局树：笔记模式的窗格结构。
 *
 *  只有两种节点——叶子（一组标签）与分屏（横或竖 + 比例 + 两个子节点）。
 *  所有操作都是纯函数，返回新树，方便单测与撤销；渲染层只负责把树画出来。
 *
 *  不变量：
 *  1. 至少一个叶子；允许空叶子（新建分屏时还没有文件），关闭时才移除。
 *  2. 不存在只有一个子节点的分屏：`normalize` 负责提升。
 *  3. `ratio` 夹在 0.15–0.85，避免某一栏被拖到不可见。
 *  4. 叶子数 ≤ 4：超过之后分屏收益小于认知成本。
 */

export interface LeafNode {
  kind: "leaf";
  id: string;
  tabs: string[];
  active: string | null;
}

export interface SplitNode {
  kind: "split";
  id: string;
  dir: "row" | "col";
  ratio: number;
  first: LayoutNode;
  second: LayoutNode;
}

export type LayoutNode = LeafNode | SplitNode;
export type SplitSide = "left" | "right" | "top" | "bottom";

export const MAX_LEAVES = 4;
export const MIN_RATIO = 0.15;
export const MAX_RATIO = 0.85;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function createLeaf(
  id: string,
  tabs: string[] = [],
  active: string | null = null,
): LeafNode {
  return { kind: "leaf", id, tabs, active };
}

export function isLeaf(node: LayoutNode): node is LeafNode {
  return node.kind === "leaf";
}

export function findLeaf(node: LayoutNode, id: string): LeafNode | null {
  if (isLeaf(node)) return node.id === id ? node : null;
  return findLeaf(node.first, id) ?? findLeaf(node.second, id);
}

export function collectLeaves(node: LayoutNode, out: LeafNode[] = []): LeafNode[] {
  if (isLeaf(node)) {
    out.push(node);
    return out;
  }
  collectLeaves(node.first, out);
  collectLeaves(node.second, out);
  return out;
}

export function mapLeaves(node: LayoutNode, run: (leaf: LeafNode) => LeafNode): LayoutNode {
  if (isLeaf(node)) return run(node);
  return {
    ...node,
    first: mapLeaves(node.first, run),
    second: mapLeaves(node.second, run),
  };
}

export function updateLeaf(
  node: LayoutNode,
  id: string,
  run: (leaf: LeafNode) => LeafNode,
): LayoutNode {
  return mapLeaves(node, (leaf) => (leaf.id === id ? run(leaf) : leaf));
}

function replaceLeaf(node: LayoutNode, id: string, next: LayoutNode): LayoutNode {
  if (isLeaf(node)) return node.id === id ? next : node;
  return {
    ...node,
    first: replaceLeaf(node.first, id, next),
    second: replaceLeaf(node.second, id, next),
  };
}

/** 把某个叶子一分为二。达到上限或目标不存在时原样返回。 */
export function splitLeaf(
  root: LayoutNode,
  targetId: string,
  side: SplitSide,
  newLeafId: string,
): LayoutNode {
  const target = findLeaf(root, targetId);
  if (!target || collectLeaves(root).length >= MAX_LEAVES) return root;

  const fresh = createLeaf(newLeafId);
  const before = side === "left" || side === "top";
  return replaceLeaf(root, targetId, {
    kind: "split",
    id: `split-${newLeafId}`,
    dir: side === "left" || side === "right" ? "row" : "col",
    ratio: 0.5,
    first: before ? fresh : target,
    second: before ? target : fresh,
  });
}

/** 移除一个叶子；整棵树只剩它时返回 null，由调用方补一个空叶子。 */
export function removeLeaf(node: LayoutNode, id: string): LayoutNode | null {
  if (isLeaf(node)) return node.id === id ? null : node;

  const first = removeLeaf(node.first, id);
  const second = removeLeaf(node.second, id);
  if (!first) return second;
  if (!second) return first;
  return { ...node, first, second };
}

export function normalize(node: LayoutNode | null): LayoutNode | null {
  if (!node) return null;
  if (isLeaf(node)) return node;

  const first = normalize(node.first);
  const second = normalize(node.second);
  if (!first) return second;
  if (!second) return first;
  return { ...node, ratio: clampRatio(node.ratio), first, second };
}

export function clampRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.5;
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));
}

export function setRatio(node: LayoutNode, splitId: string, ratio: number): LayoutNode {
  if (isLeaf(node)) return node;
  if (node.id === splitId) return { ...node, ratio: clampRatio(ratio) };
  return {
    ...node,
    first: setRatio(node.first, splitId, ratio),
    second: setRatio(node.second, splitId, ratio),
  };
}

/** 一个分屏的两块子矩形。渲染与命中测试共用，避免两处各算一遍算错。 */
export function childrenRects(node: SplitNode, rect: Rect): { first: Rect; second: Rect } {
  if (node.dir === "row") {
    const w = rect.w * node.ratio;
    return {
      first: { x: rect.x, y: rect.y, w, h: rect.h },
      second: { x: rect.x + w, y: rect.y, w: rect.w - w, h: rect.h },
    };
  }
  const h = rect.h * node.ratio;
  return {
    first: { x: rect.x, y: rect.y, w: rect.w, h },
    second: { x: rect.x, y: rect.y + h, w: rect.w, h: rect.h - h },
  };
}

/** 每个叶子在单位矩形里的位置，用来算"上下左右相邻的是谁"，也用来摆 DOM。 */
export function boundsOf(
  node: LayoutNode,
  rect: Rect = { x: 0, y: 0, w: 1, h: 1 },
  out: Map<string, Rect> = new Map(),
): Map<string, Rect> {
  if (isLeaf(node)) {
    out.set(node.id, rect);
    return out;
  }
  const { first, second } = childrenRects(node, rect);
  boundsOf(node.first, first, out);
  boundsOf(node.second, second, out);
  return out;
}

export interface SplitLine {
  id: string;
  dir: "row" | "col";
  rect: Rect;
  ratio: number;
}

/** 所有分隔条的位置。叶子是平铺渲染的，分隔条只能从树上单独取。 */
export function splitLines(
  node: LayoutNode,
  rect: Rect = { x: 0, y: 0, w: 1, h: 1 },
  out: SplitLine[] = [],
): SplitLine[] {
  if (isLeaf(node)) return out;
  out.push({ id: node.id, dir: node.dir, rect, ratio: node.ratio });
  const { first, second } = childrenRects(node, rect);
  splitLines(node.first, first, out);
  splitLines(node.second, second, out);
  return out;
}

export type Direction = "left" | "right" | "up" | "down";

/** 方向键 / 关闭窗格之后该把焦点交给谁：先看方向是否一致，再看偏移是否最小。 */
export function neighborOf(root: LayoutNode, id: string, dir: Direction): string | null {
  const rects = boundsOf(root);
  const self = rects.get(id);
  if (!self) return null;

  const cx = self.x + self.w / 2;
  const cy = self.y + self.h / 2;
  let best: { id: string; score: number } | null = null;

  for (const [otherId, rect] of rects) {
    if (otherId === id) continue;
    const dx = rect.x + rect.w / 2 - cx;
    const dy = rect.y + rect.h / 2 - cy;
    const ahead = dir === "left" ? -dx : dir === "right" ? dx : dir === "up" ? -dy : dy;
    if (ahead <= 0) continue;

    const across = dir === "left" || dir === "right" ? Math.abs(dy) : Math.abs(dx);
    const score = ahead + across * 2;
    if (!best || score < best.score) best = { id: otherId, score };
  }

  return best ? best.id : null;
}

/** 工具栏下拉的落点：贴着触发按钮，但整块留在视口内。
 *
 *  纯计算，不碰 DOM，方便把"从下边/右边穿出去"钉成单测。
 *  下方放不下就翻到上方；上方也放不下（矮窗口）再夹回视口。 */

const GAP = 6;
const EDGE = 8;

export interface AnchorRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface BoxSize {
  width: number;
  height: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export interface MenuBox {
  left: number;
  top: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

export function menuPosition(anchor: AnchorRect, size: BoxSize, viewport: Viewport): MenuBox {
  const width = Math.max(0, Math.min(size.width, viewport.width - EDGE * 2));
  const height = Math.max(0, Math.min(size.height, viewport.height - EDGE * 2));
  const maxLeft = Math.max(EDGE, viewport.width - width - EDGE);
  const maxTop = Math.max(EDGE, viewport.height - height - EDGE);

  let left = anchor.left;
  if (left + width > viewport.width - EDGE) left = anchor.right - width;
  left = clamp(left, EDGE, maxLeft);

  const below = anchor.bottom + GAP;
  const above = anchor.top - height - GAP;
  let top = below;
  if (below + height > viewport.height - EDGE) {
    top = above >= EDGE ? above : maxTop;
  }
  top = clamp(top, EDGE, maxTop);

  return { left, top };
}

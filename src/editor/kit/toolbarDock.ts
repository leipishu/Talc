import type { ToolbarDock } from "../../app/settings";

/** 格式栏缩放范围：滚轮与设置页共用同一组边界（只依赖类型，方便单测在 node 里跑） */
export const SCALE_MIN = 0.8;
export const SCALE_MAX = 1.3;
/** 滚轮一格调多少缩放；设置页的滑杆也按这个步进走 */
export const SCALE_STEP = 0.05;
/** 指针进入容器边缘这一比例以内就算要靠边停靠 */
const EDGE_ZONE = 0.26;
/** 停靠预览 / 幽灵落位离容器边缘的间距（与 CSS 里的浮层边距对齐） */
export const DOCK_GAP = 10;
export interface DockBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface DockRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 缩放夹回范围并按百分位取整，避免滚轮累积出 0.999999 这类浮点尾巴 */
export function clampScale(value: number): number {
  const clamped = Math.min(SCALE_MAX, Math.max(SCALE_MIN, value));
  return Math.round(clamped * 100) / 100;
}

/** 滚轮一格：向上滚放大、向下滚缩小，吸附到 0.05 的格点 */
export function stepScale(current: number, deltaY: number): number {
  if (deltaY === 0) return clampScale(current);
  const dir = deltaY < 0 ? 1 : -1;
  const stepped = Math.round((current + dir * SCALE_STEP) / SCALE_STEP) * SCALE_STEP;
  return clampScale(stepped);
}

/** 指针落在容器哪条边附近：左 / 右 / 下；都不靠边就回顶部居中。
 *  角落同时命中时取相对距离最近的那条。 */
export function dockAt(px: number, py: number, box: DockBox): ToolbarDock {
  if (box.width <= 0 || box.height <= 0) return "top";
  const dl = (px - box.left) / box.width;
  const dr = (box.right - px) / box.width;
  const db = (box.bottom - py) / box.height;
  const best = Math.min(dl, dr, db);
  if (best > EDGE_ZONE) return "top";
  if (best === dl) return "left";
  if (best === dr) return "right";
  return "bottom";
}

/** 吸附时先收成的一格（第一个按钮）边长：与格式栏高度一致 */
export const CELL_SIZE = 36;

/** 吸附落位时的「单格」矩形：横排收成左侧一格，竖排收成顶部一格 */
export function cellRect(rect: DockRect, dock: ToolbarDock, scale: number): DockRect {
  const side = Math.round(CELL_SIZE * scale * 100) / 100;
  if (dock === "left" || dock === "right") {
    return { x: rect.x, y: rect.y, width: rect.width, height: side };
  }
  return { x: rect.x, y: rect.y, width: side, height: rect.height };
}

/** 落点预览 / 幽灵落位的矩形（视口坐标）：横排贴顶 / 底居中，竖排贴左 / 右居中 */
export function dockRect(dock: ToolbarDock, box: DockBox, width: number, height: number): DockRect {
  if (dock === "left") {
    return { x: box.left + DOCK_GAP, y: box.top + (box.height - height) / 2, width, height };
  }
  if (dock === "right") {
    const x = box.right - DOCK_GAP - width;
    return { x, y: box.top + (box.height - height) / 2, width, height };
  }
  const x = box.left + (box.width - width) / 2;
  const y = dock === "bottom" ? box.bottom - DOCK_GAP - height : box.top + DOCK_GAP;
  return { x, y, width, height };
}

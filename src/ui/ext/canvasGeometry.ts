import { boundsOf, type Rect, type SceneElement, type SceneTool } from "../../ext/scene";

/** 白板的几何：吸附、包围盒、拖动、缩放。都是纯函数，方便单测。 */

export interface Point {
  x: number;
  y: number;
}

export type RectHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export type Handle = RectHandle | "p1" | "p2";

export const GRID = 8;

export function snapValue(value: number, on: boolean): number {
  return on ? Math.round(value / GRID) * GRID : value;
}

export function normalizeRect(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

/** 框选：只要与选框相交就算选中（不必完全包含）。 */
export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function unionOf(rects: Rect[]): Rect {
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.w));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.h));
  return { x: left, y: top, w: right - left, h: bottom - top };
}

function shift(el: SceneElement, dx: number, dy: number): SceneElement {
  if (el.t === "arrow") {
    return {
      ...el,
      x: el.x + dx,
      y: el.y + dy,
      x2: (el.x2 ?? el.x + 120) + dx,
      y2: (el.y2 ?? el.y) + dy,
    };
  }
  return { ...el, x: el.x + dx, y: el.y + dy };
}

/** 位移由调用方算好（含吸附）；多选时用同一个增量，相对位置不变。 */
export function moveBy(el: SceneElement, dx: number, dy: number): SceneElement {
  return shift(el, dx, dy);
}

function resizeRect(start: Rect, handle: RectHandle, point: Point, snap: boolean): Rect {
  let { x, y, w, h } = start;
  const px = snapValue(point.x, snap);
  const py = snapValue(point.y, snap);

  if (handle.includes("w")) {
    w = start.x + start.w - px;
    x = px;
  }
  if (handle.includes("e")) w = px - start.x;
  if (handle.includes("n")) {
    h = start.y + start.h - py;
    y = py;
  }
  if (handle.includes("s")) h = py - start.y;

  // 拖过头不翻转，停在最小尺寸；固定住对面的边
  if (w < 8) {
    w = 8;
    if (handle.includes("w")) x = start.x + start.w - 8;
  }
  if (h < 8) {
    h = 8;
    if (handle.includes("n")) y = start.y + start.h - 8;
  }
  return { x, y, w, h };
}

export function resizeElement(
  el: SceneElement,
  handle: Handle,
  point: Point,
  snap: boolean,
): SceneElement {
  const target = { x: snapValue(point.x, snap), y: snapValue(point.y, snap) };
  if (el.t === "arrow") {
    if (handle === "p1") return { ...el, x: target.x, y: target.y };
    return { ...el, x2: target.x, y2: target.y };
  }
  if (el.t === "text") return el;
  const next = resizeRect(boundsOf(el), handle as RectHandle, point, snap);
  return { ...el, x: next.x, y: next.y, w: next.w, h: next.h };
}

export function createElement(tool: SceneTool, point: Point, color: string): SceneElement {
  if (tool === "arrow") {
    return { t: "arrow", x: point.x, y: point.y, x2: point.x, y2: point.y, color };
  }
  if (tool === "text") return { t: "text", x: point.x, y: point.y, text: "文本", color };
  const shape = tool === "ellipse" ? "ellipse" : "rect";
  return { t: shape, x: point.x, y: point.y, w: 0, h: 0, color };
}

/** 点一下就松手：补成默认尺寸，否则画布上什么都没有。 */
export function finishDraw(el: SceneElement): SceneElement {
  if (el.t === "rect" || el.t === "ellipse") {
    return { ...el, w: Math.max(120, el.w ?? 0), h: Math.max(70, el.h ?? 0) };
  }
  if (el.t === "arrow" && el.x2 === el.x && el.y2 === el.y) {
    return { ...el, x2: el.x + 120, y2: el.y };
  }
  return el;
}

/** 拖动过程中的临时几何：拉框时实时算尺寸，不吸附（松手再对齐）。 */
export function drawTo(el: SceneElement, point: Point): SceneElement {
  if (el.t === "arrow") return { ...el, x2: point.x, y2: point.y };
  if (el.t === "text") return el;
  return { ...el, w: Math.max(8, point.x - el.x), h: Math.max(8, point.y - el.y) };
}

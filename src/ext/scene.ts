/** 白板场景：一块画布 + 一组图元，整体存成 JSON 放在 ```canvas 围栏里。
 *  只支持够用的四类图元（矩形、椭圆、箭头、文字）——白板是用来把想法摆出来
 *  的，不是矢量绘图软件；图元越少，Markdown 里的场景越容易读、越容易手改。 */

export type SceneTool = "select" | "rect" | "ellipse" | "arrow" | "text";
export type SceneShape = Exclude<SceneTool, "select">;

export interface SceneElement {
  t: SceneShape;
  x: number;
  y: number;
  w?: number;
  h?: number;
  x2?: number;
  y2?: number;
  text?: string;
  color?: string;
}

export interface Scene {
  w: number;
  h: number;
  elements: SceneElement[];
}

export const SCENE_W = 960;
export const SCENE_H = 540;
export const SCENE_COLORS = ["accent", "blue", "amber", "rose", "green", "violet"] as const;
export const MAX_ELEMENTS = 240;

export function emptyScene(): Scene {
  return { w: SCENE_W, h: SCENE_H, elements: [] };
}

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value.slice(0, 200) : undefined;
}

const SHAPES: SceneShape[] = ["rect", "ellipse", "arrow", "text"];

function parseElement(raw: unknown): SceneElement | null {
  const item = object(raw);
  const shape = item.t;
  if (typeof shape !== "string" || !SHAPES.includes(shape as SceneShape)) return null;
  const element: SceneElement = {
    t: shape as SceneShape,
    x: num(item.x, 0),
    y: num(item.y, 0),
    color: text(item.color),
    text: text(item.text),
  };
  if (element.t === "rect" || element.t === "ellipse") {
    element.w = Math.max(8, num(item.w, 160));
    element.h = Math.max(8, num(item.h, 90));
  }
  if (element.t === "arrow") {
    element.x2 = num(item.x2, element.x + 120);
    element.y2 = num(item.y2, element.y);
  }
  return element;
}

/** 解析失败返回 null：调用方决定是显示原文还是提示。空串视为一张空画布。 */
export function parseScene(src: string): Scene | null {
  const trimmed = src.trim();
  if (!trimmed) return emptyScene();
  try {
    const raw = object(JSON.parse(trimmed));
    const elements = Array.isArray(raw.elements)
      ? raw.elements.map(parseElement).filter((item): item is SceneElement => item !== null)
      : [];
    return {
      w: Math.max(240, num(raw.w, SCENE_W)),
      h: Math.max(160, num(raw.h, SCENE_H)),
      elements: elements.slice(0, MAX_ELEMENTS),
    };
  } catch {
    return null;
  }
}

export function sceneToJson(scene: Scene): string {
  return JSON.stringify(scene, null, 2);
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 图元的外接矩形。文字没有真实排版信息，按字数估一个够用的宽度，
 *  用于框选与多选包围盒——差几个像素不影响选择。 */
export function boundsOf(el: SceneElement): Rect {
  if (el.t === "arrow") {
    const x2 = el.x2 ?? el.x + 120;
    const y2 = el.y2 ?? el.y;
    return {
      x: Math.min(el.x, x2),
      y: Math.min(el.y, y2),
      w: Math.abs(x2 - el.x),
      h: Math.abs(y2 - el.y),
    };
  }
  if (el.t === "text") {
    const chars = el.text?.length ?? 2;
    return { x: el.x, y: el.y - 18, w: Math.max(40, chars * 13), h: 26 };
  }
  return { x: el.x, y: el.y, w: el.w ?? 160, h: el.h ?? 90 };
}

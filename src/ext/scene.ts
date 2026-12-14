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

function parseJson(src: string): Scene | null {
  try {
    const raw = object(JSON.parse(src));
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

/** 行式写法：一行一个图元，手写比 JSON 省事得多。
 *
 *      rect 40 40 200 100 "写作"
 *      arrow 240 90 360 90
 *      ellipse 400 40 120 80 "决策"
 *      text 40 200 "说明文字"
 *
 *  坐标与尺寸是画布坐标；末尾可以再跟一个颜色名（accent/blue/amber/…）。
 *  画布大小按内容自动外扩，不用手写 w/h。 */
const SCRIPT = /^(rect|ellipse|arrow|text)\s+(.+)$/i;

function words(line: string): string[] {
  const out: string[] = [];
  for (const match of line.matchAll(/"([^"]*)"|(\S+)/g)) out.push(match[1] ?? match[2] ?? "");
  return out;
}

function colorOf(token: string | undefined): string | undefined {
  return token && (SCENE_COLORS as readonly string[]).includes(token) ? token : undefined;
}

function scriptElement(line: string): SceneElement | null {
  const head = SCRIPT.exec(line);
  if (!head) return null;
  const shape = head[1].toLowerCase() as SceneShape;
  const parts = words(head[2]);
  const numbers = parts.map((part) => Number(part));
  if (numbers.slice(0, 2).some((value) => !Number.isFinite(value))) return null;

  const label = parts.find((part) => Number.isNaN(Number(part)) && !colorOf(part));
  const color = parts.map(colorOf).find(Boolean);
  const [x = 0, y = 0, a = 0, b = 0] = numbers;

  if (shape === "arrow") {
    return { t: "arrow", x, y, x2: a, y2: b, color };
  }
  if (shape === "text") {
    return { t: "text", x, y, text: label, color };
  }
  return { t: shape, x, y, w: Math.max(8, a), h: Math.max(8, b), text: label, color };
}

function parseScript(src: string): Scene | null {
  const elements: SceneElement[] = [];
  for (const raw of src.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const element = scriptElement(line);
    if (element) elements.push(element);
  }
  if (elements.length === 0) return null;

  const right = Math.max(
    ...elements.map((el) =>
      el.t === "arrow" ? Math.max(el.x, el.x2 ?? el.x) : el.x + (el.w ?? 0),
    ),
  );
  const bottom = Math.max(
    ...elements.map((el) =>
      el.t === "arrow" ? Math.max(el.y, el.y2 ?? el.y) : el.y + (el.h ?? 0),
    ),
  );
  return {
    w: Math.max(320, Math.ceil(right) + 48),
    h: Math.max(200, Math.ceil(bottom) + 48),
    elements: elements.slice(0, MAX_ELEMENTS),
  };
}

/** 解析失败返回 null：调用方决定是显示原文还是提示。空串视为一张空画布。
 *  以 `{` 开头按 JSON 解析（可视化编辑器写回的就是这个），否则按行式写法。 */
export function parseScene(src: string): Scene | null {
  const trimmed = src.trim();
  if (!trimmed) return emptyScene();
  return trimmed.startsWith("{") ? parseJson(trimmed) : parseScript(trimmed);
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

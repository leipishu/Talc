import { escapeHtml } from "./html";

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

function label(value: string | undefined): string {
  if (!value) return "";
  const one = value.replace(/\s+/g, " ").trim();
  return escapeHtml(one.length > 28 ? `${one.slice(0, 27)}…` : one);
}

function color(el: SceneElement): string {
  return el.color && el.color !== "" ? el.color : "accent";
}

function rect(el: SceneElement, index: number, interactive: boolean): string {
  const w = el.w ?? 160;
  const h = el.h ?? 90;
  const attrs = interactive ? ` data-el="${index}"` : "";
  const body = label(el.text);
  const caption = body
    ? `<text x="${el.x + w / 2}" y="${el.y + h / 2}" class="ext-canvas__label">${body}</text>`
    : "";
  return `<g${attrs} data-color="${color(el)}"><rect x="${el.x}" y="${el.y}" width="${w}" height="${h}" rx="10" class="ext-canvas__shape"/>${caption}</g>`;
}

function ellipse(el: SceneElement, index: number, interactive: boolean): string {
  const w = el.w ?? 160;
  const h = el.h ?? 90;
  const attrs = interactive ? ` data-el="${index}"` : "";
  const body = label(el.text);
  const caption = body
    ? `<text x="${el.x + w / 2}" y="${el.y + h / 2}" class="ext-canvas__label">${body}</text>`
    : "";
  return `<g${attrs} data-color="${color(el)}"><ellipse cx="${el.x + w / 2}" cy="${el.y + h / 2}" rx="${w / 2}" ry="${h / 2}" class="ext-canvas__shape"/>${caption}</g>`;
}

function arrowHead(x1: number, y1: number, x2: number, y2: number): string {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const size = 10;
  const left = `${x2 - size * Math.cos(angle - 0.45)},${y2 - size * Math.sin(angle - 0.45)}`;
  const right = `${x2 - size * Math.cos(angle + 0.45)},${y2 - size * Math.sin(angle + 0.45)}`;
  return `<polygon points="${x2},${y2} ${left} ${right}" class="ext-canvas__head"/>`;
}

function arrow(el: SceneElement, index: number, interactive: boolean): string {
  const x2 = el.x2 ?? el.x + 120;
  const y2 = el.y2 ?? el.y;
  const attrs = interactive ? ` data-el="${index}"` : "";
  const body = label(el.text);
  const caption = body
    ? `<text x="${(el.x + x2) / 2}" y="${(el.y + y2) / 2 - 8}" class="ext-canvas__label">${body}</text>`
    : "";
  return `<g${attrs} data-color="${color(el)}"><line x1="${el.x}" y1="${el.y}" x2="${x2}" y2="${y2}" class="ext-canvas__line"/>${arrowHead(el.x, el.y, x2, y2)}${caption}</g>`;
}

function textNode(el: SceneElement, index: number, interactive: boolean): string {
  const attrs = interactive ? ` data-el="${index}"` : "";
  return `<g${attrs} data-color="${color(el)}"><text x="${el.x}" y="${el.y}" class="ext-canvas__text">${label(el.text) || "文本"}</text></g>`;
}

function elementSvg(el: SceneElement, index: number, interactive: boolean): string {
  if (el.t === "rect") return rect(el, index, interactive);
  if (el.t === "ellipse") return ellipse(el, index, interactive);
  if (el.t === "arrow") return arrow(el, index, interactive);
  return textNode(el, index, interactive);
}

/** 预览、编辑器里的块、白板弹窗共用这一份渲染：同一份 JSON 在哪都长一样。 */
export function sceneSvg(
  scene: Scene,
  options: { interactive?: boolean; selected?: number } = {},
): string {
  const interactive = options.interactive === true;
  const parts = scene.elements.map((el, index) => {
    const svg = elementSvg(el, index, interactive);
    return options.selected === index ? svg.replace("<g", '<g class="is-on"') : svg;
  });
  return `<svg class="ext-canvas__svg" viewBox="0 0 ${scene.w} ${scene.h}" preserveAspectRatio="xMidYMid meet" role="img">${parts.join("")}</svg>`;
}

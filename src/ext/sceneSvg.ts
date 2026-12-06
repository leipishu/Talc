import { escapeHtml } from "./html";
import { boundsOf, type Rect, type Scene, type SceneElement } from "./scene";

/** 场景渲染：预览、编辑器里的块、白板弹窗共用同一份。
 *  交互态多画三样东西：图元编号（命中测试）、选中轮廓、缩放手柄。 */

const HANDLE = 12;

function label(value: string | undefined): string {
  if (!value) return "";
  const one = value.replace(/\s+/g, " ").trim();
  return escapeHtml(one.length > 28 ? `${one.slice(0, 27)}…` : one);
}

function color(el: SceneElement): string {
  return el.color && el.color !== "" ? el.color : "accent";
}

function attrs(index: number, interactive: boolean, active: boolean): string {
  if (!interactive) return active ? ' class="is-on"' : "";
  return ` data-el="${index}"${active ? ' class="is-on"' : ""}`;
}

function rect(el: SceneElement, index: number, interactive: boolean, active: boolean): string {
  const w = el.w ?? 160;
  const h = el.h ?? 90;
  const body = label(el.text);
  const caption = body
    ? `<text x="${el.x + w / 2}" y="${el.y + h / 2}" class="ext-canvas__label">${body}</text>`
    : "";
  return `<g${attrs(index, interactive, active)} data-color="${color(el)}"><rect x="${el.x}" y="${el.y}" width="${w}" height="${h}" rx="10" class="ext-canvas__shape"/>${caption}</g>`;
}

function ellipse(el: SceneElement, index: number, interactive: boolean, active: boolean): string {
  const w = el.w ?? 160;
  const h = el.h ?? 90;
  const body = label(el.text);
  const caption = body
    ? `<text x="${el.x + w / 2}" y="${el.y + h / 2}" class="ext-canvas__label">${body}</text>`
    : "";
  return `<g${attrs(index, interactive, active)} data-color="${color(el)}"><ellipse cx="${el.x + w / 2}" cy="${el.y + h / 2}" rx="${w / 2}" ry="${h / 2}" class="ext-canvas__shape"/>${caption}</g>`;
}

function arrowHead(x1: number, y1: number, x2: number, y2: number): string {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const size = 10;
  const left = `${x2 - size * Math.cos(angle - 0.45)},${y2 - size * Math.sin(angle - 0.45)}`;
  const right = `${x2 - size * Math.cos(angle + 0.45)},${y2 - size * Math.sin(angle + 0.45)}`;
  return `<polygon points="${x2},${y2} ${left} ${right}" class="ext-canvas__head"/>`;
}

function arrow(el: SceneElement, index: number, interactive: boolean, active: boolean): string {
  const x2 = el.x2 ?? el.x + 120;
  const y2 = el.y2 ?? el.y;
  const body = label(el.text);
  const caption = body
    ? `<text x="${(el.x + x2) / 2}" y="${(el.y + y2) / 2 - 8}" class="ext-canvas__label">${body}</text>`
    : "";
  return `<g${attrs(index, interactive, active)} data-color="${color(el)}"><line x1="${el.x}" y1="${el.y}" x2="${x2}" y2="${y2}" class="ext-canvas__line"/>${arrowHead(el.x, el.y, x2, y2)}${caption}</g>`;
}

function textNode(el: SceneElement, index: number, interactive: boolean, active: boolean): string {
  return `<g${attrs(index, interactive, active)} data-color="${color(el)}"><text x="${el.x}" y="${el.y}" class="ext-canvas__text">${label(el.text) || "文本"}</text></g>`;
}

function elementSvg(
  el: SceneElement,
  index: number,
  interactive: boolean,
  active: boolean,
): string {
  if (el.t === "rect") return rect(el, index, interactive, active);
  if (el.t === "ellipse") return ellipse(el, index, interactive, active);
  if (el.t === "arrow") return arrow(el, index, interactive, active);
  return textNode(el, index, interactive, active);
}

function handle(x: number, y: number, id: string, index: number): string {
  return `<rect class="ext-canvas__handle" data-handle="${id}" data-el="${index}" x="${x - HANDLE / 2}" y="${y - HANDLE / 2}" width="${HANDLE}" height="${HANDLE}" rx="2"/>`;
}

/** 单选时给八个缩放手柄；箭头只给两个端点。文字没有几何手柄。 */
function handlesFor(el: SceneElement, index: number): string {
  if (el.t === "arrow") {
    return (
      handle(el.x, el.y, "p1", index) + handle(el.x2 ?? el.x + 120, el.y2 ?? el.y, "p2", index)
    );
  }
  if (el.t === "text") return "";
  const b = boundsOf(el);
  const midX = b.x + b.w / 2;
  const midY = b.y + b.h / 2;
  const right = b.x + b.w;
  const bottom = b.y + b.h;
  return [
    handle(b.x, b.y, "nw", index),
    handle(midX, b.y, "n", index),
    handle(right, b.y, "ne", index),
    handle(right, midY, "e", index),
    handle(right, bottom, "se", index),
    handle(midX, bottom, "s", index),
    handle(b.x, bottom, "sw", index),
    handle(b.x, midY, "w", index),
  ].join("");
}

function unionOf(rects: Rect[]): Rect {
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.w));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.h));
  return { x: left, y: top, w: right - left, h: bottom - top };
}

function selectBox(rects: Rect[]): string {
  const b = unionOf(rects);
  return `<rect class="ext-canvas__selectbox" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="4"/>`;
}

export interface SceneSvgOptions {
  interactive?: boolean;
  /** 选中的图元下标（多选） */
  selected?: number[];
  /** 是否画缩放手柄；默认交互态下画 */
  handles?: boolean;
}

export function sceneSvg(scene: Scene, options: SceneSvgOptions = {}): string {
  const interactive = options.interactive === true;
  const selected = new Set(options.selected ?? []);
  const parts = scene.elements.map((el, index) =>
    elementSvg(el, index, interactive, selected.has(index)),
  );

  if (interactive && selected.size > 0) {
    const picked = [...selected]
      .sort((a, b) => a - b)
      .map((index) => scene.elements[index])
      .filter((el): el is SceneElement => el !== undefined);
    const first = picked[0];
    const index = [...selected][0] ?? 0;
    if (picked.length > 1) parts.push(selectBox(picked.map(boundsOf)));
    else if (first && options.handles !== false) parts.push(handlesFor(first, index));
  }

  return `<svg class="ext-canvas__svg" viewBox="0 0 ${scene.w} ${scene.h}" preserveAspectRatio="xMidYMid meet" role="img">${parts.join("")}</svg>`;
}

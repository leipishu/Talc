import { escapeHtml } from "./html";
import { boundsOf, type Rect, type Scene, type SceneElement } from "./scene";

/** 场景渲染：预览、编辑器里的块、白板弹窗共用同一份。
 *  交互态多画三样东西：图元编号（命中测试）、选中轮廓、缩放手柄。 */

const HANDLE = 12;

/** 独立导出（DOCX/PDF/HTML）用的固定色板。
 *
 *  应用里的颜色来自 CSS（`--shape` 与 `color-mix()`），而 resvg 与 Typst 的
 *  SVG 渲染器都不认 CSS 自定义属性，也不认 `color-mix()`。导出时把颜色写成
 *  内联属性，白板才不会变成一堆没有填充的线框。 */
const EXPORT_PALETTE: Record<string, string> = {
  accent: "#5e7a66",
  blue: "#6f9df0",
  amber: "#d9a441",
  rose: "#d9708a",
  green: "#4f9d6b",
  violet: "#8f7bd8",
};
const EXPORT_INK = "#2b2b2e";
const EXPORT_FONT = "'PingFang SC','Microsoft YaHei',sans-serif";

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

function tone(el: SceneElement): string {
  return EXPORT_PALETTE[color(el)] ?? EXPORT_PALETTE.accent;
}

function shapeStyle(el: SceneElement, standalone: boolean): string {
  if (!standalone) return ' class="ext-canvas__shape"';
  return ` fill="${tone(el)}" fill-opacity="0.16" stroke="${tone(el)}" stroke-width="1.6"`;
}

function lineStyle(el: SceneElement, standalone: boolean): string {
  if (!standalone) return ' class="ext-canvas__line"';
  return ` fill="none" stroke="${tone(el)}" stroke-width="1.8"`;
}

function headStyle(el: SceneElement, standalone: boolean): string {
  if (!standalone) return ' class="ext-canvas__head"';
  return ` fill="${tone(el)}"`;
}

function labelStyle(standalone: boolean, centered: boolean): string {
  if (!standalone) {
    return centered ? ' class="ext-canvas__label"' : ' class="ext-canvas__text"';
  }
  const anchor = centered ? ' text-anchor="middle" dominant-baseline="middle"' : "";
  return ` fill="${EXPORT_INK}" font-family="${EXPORT_FONT}" font-size="15"${anchor}`;
}

function rect(
  el: SceneElement,
  index: number,
  interactive: boolean,
  active: boolean,
  plain: boolean,
): string {
  const w = el.w ?? 160;
  const h = el.h ?? 90;
  const body = label(el.text);
  const caption = body
    ? `<text x="${el.x + w / 2}" y="${el.y + h / 2}"${labelStyle(plain, true)}>${body}</text>`
    : "";
  return `<g${attrs(index, interactive, active)} data-color="${color(el)}"><rect x="${el.x}" y="${el.y}" width="${w}" height="${h}" rx="10"${shapeStyle(el, plain)}/>${caption}</g>`;
}

function ellipse(
  el: SceneElement,
  index: number,
  interactive: boolean,
  active: boolean,
  plain: boolean,
): string {
  const w = el.w ?? 160;
  const h = el.h ?? 90;
  const body = label(el.text);
  const caption = body
    ? `<text x="${el.x + w / 2}" y="${el.y + h / 2}"${labelStyle(plain, true)}>${body}</text>`
    : "";
  return `<g${attrs(index, interactive, active)} data-color="${color(el)}"><ellipse cx="${el.x + w / 2}" cy="${el.y + h / 2}" rx="${w / 2}" ry="${h / 2}"${shapeStyle(el, plain)}/>${caption}</g>`;
}

function arrowHead(el: SceneElement, x2: number, y2: number, plain: boolean): string {
  const x1 = el.x;
  const y1 = el.y;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const size = 10;
  const left = `${x2 - size * Math.cos(angle - 0.45)},${y2 - size * Math.sin(angle - 0.45)}`;
  const right = `${x2 - size * Math.cos(angle + 0.45)},${y2 - size * Math.sin(angle + 0.45)}`;
  return `<polygon points="${x2},${y2} ${left} ${right}"${headStyle(el, plain)}/>`;
}

function arrow(
  el: SceneElement,
  index: number,
  interactive: boolean,
  active: boolean,
  plain: boolean,
): string {
  const x2 = el.x2 ?? el.x + 120;
  const y2 = el.y2 ?? el.y;
  const body = label(el.text);
  const caption = body
    ? `<text x="${(el.x + x2) / 2}" y="${(el.y + y2) / 2 - 8}"${labelStyle(plain, true)}>${body}</text>`
    : "";
  return `<g${attrs(index, interactive, active)} data-color="${color(el)}"><line x1="${el.x}" y1="${el.y}" x2="${x2}" y2="${y2}"${lineStyle(el, plain)}/>${arrowHead(el, x2, y2, plain)}${caption}</g>`;
}

function textNode(
  el: SceneElement,
  index: number,
  interactive: boolean,
  active: boolean,
  plain: boolean,
): string {
  return `<g${attrs(index, interactive, active)} data-color="${color(el)}"><text x="${el.x}" y="${el.y}"${labelStyle(plain, false)}>${label(el.text) || "文本"}</text></g>`;
}

function elementSvg(
  el: SceneElement,
  index: number,
  interactive: boolean,
  active: boolean,
  plain: boolean,
): string {
  if (el.t === "rect") return rect(el, index, interactive, active, plain);
  if (el.t === "ellipse") return ellipse(el, index, interactive, active, plain);
  if (el.t === "arrow") return arrow(el, index, interactive, active, plain);
  return textNode(el, index, interactive, active, plain);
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
  /** 独立导出：颜色与字体写成内联属性，不依赖应用样式表。 */
  standalone?: boolean;
}

export function sceneSvg(scene: Scene, options: SceneSvgOptions = {}): string {
  const interactive = options.interactive === true;
  const plain = options.standalone === true;
  const selected = new Set(options.selected ?? []);
  const parts = scene.elements.map((el, index) =>
    elementSvg(el, index, interactive, selected.has(index), plain),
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

  const cls = plain ? "" : ' class="ext-canvas__svg"';
  return `<svg${cls} viewBox="0 0 ${scene.w} ${scene.h}" preserveAspectRatio="xMidYMid meet" role="img">${parts.join("")}</svg>`;
}

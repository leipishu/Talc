/** 拖拽落点分区：一个窗格被切成五块——四条边带 + 中心。
 *
 *  这里是唯一的口径：命中测试、高亮画在哪、松手后落在哪，全都从 `zonesOf` 出发，
 *  免得"看起来指向 A、实际执行 B"。纯函数，不碰 DOM，可单测。
 *
 *  边带宽度取窗格尺寸的 25%，但有下限（窄窗格里太薄就点不中）与上限（大屏上
 *  不该半个窗格都是边缘）。中心始终保留至少约 40% 的宽度/高度。
 */

export type DropZone = "left" | "right" | "top" | "bottom" | "center";

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ZoneBoxes {
  left: Box;
  right: Box;
  top: Box;
  bottom: Box;
  center: Box;
  bandX: number;
  bandY: number;
}

const MIN_BAND_X = 56;
const MAX_BAND_X = 160;
const MIN_BAND_Y = 48;
const MAX_BAND_Y = 140;

/** 边带宽度：夹在上下限之间，再保证中心还剩 40% 以上。 */
function band(span: number, min: number, max: number): number {
  const wanted = Math.min(Math.max(span * 0.25, min), max);
  return Math.max(0, Math.min(wanted, span * 0.3));
}

export function zonesOf(box: Box): ZoneBoxes {
  const bandX = band(box.width, MIN_BAND_X, MAX_BAND_X);
  const bandY = band(box.height, MIN_BAND_Y, MAX_BAND_Y);
  const { left, top, width, height } = box;
  const innerW = Math.max(0, width - bandX * 2);
  const innerH = Math.max(0, height - bandY * 2);

  return {
    bandX,
    bandY,
    left: { left, top: top + bandY, width: bandX, height: innerH },
    right: { left: left + width - bandX, top: top + bandY, width: bandX, height: innerH },
    top: { left: left + bandX, top, width: innerW, height: bandY },
    bottom: { left: left + bandX, top: top + height - bandY, width: innerW, height: bandY },
    center: { left: left + bandX, top: top + bandY, width: innerW, height: innerH },
  };
}

/** 指针在哪个区。角上按"离哪条边更近"（各自按边带宽度归一化）决定，
 *  不再硬编码"左右优先"——那样右上角永远分不出上下。 */
export function zoneAt(x: number, y: number, box: Box): DropZone | null {
  if (x < box.left || x > box.left + box.width) return null;
  if (y < box.top || y > box.top + box.height) return null;

  const zones = zonesOf(box);
  if (zones.bandX <= 0 || zones.bandY <= 0) return "center";

  const toLeft = x - box.left;
  const toRight = box.left + box.width - x;
  const toTop = y - box.top;
  const toBottom = box.top + box.height - y;
  const dx = Math.min(toLeft, toRight) / zones.bandX;
  const dy = Math.min(toTop, toBottom) / zones.bandY;

  if (dx >= 1 && dy >= 1) return "center";
  if (dx <= dy) return toLeft < toRight ? "left" : "right";
  return toTop < toBottom ? "top" : "bottom";
}

/** 松手之后新窗格占哪一块：边带 → 那一半，中心 → 整块。高亮直接画这个矩形，
 *  所以"看到多大就得到多大"。 */
export function previewOf(zone: DropZone, box: Box): Box {
  const halfW = box.width / 2;
  const halfH = box.height / 2;
  if (zone === "left") return { left: box.left, top: box.top, width: halfW, height: box.height };
  if (zone === "right") {
    return { left: box.left + halfW, top: box.top, width: halfW, height: box.height };
  }
  if (zone === "top") return { left: box.left, top: box.top, width: box.width, height: halfH };
  if (zone === "bottom") {
    return { left: box.left, top: box.top + halfH, width: box.width, height: halfH };
  }
  return { ...box };
}

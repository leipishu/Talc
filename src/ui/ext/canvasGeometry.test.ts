import { describe, expect, it } from "vitest";
import type { SceneElement } from "../../ext/scene";
import {
  finishDraw,
  intersects,
  moveBy,
  normalizeRect,
  resizeElement,
  snapValue,
} from "./canvasGeometry";

const rect: SceneElement = { t: "rect", x: 100, y: 100, w: 200, h: 100 };
const arrow: SceneElement = { t: "arrow", x: 0, y: 0, x2: 100, y2: 50 };

describe("吸附与矩形", () => {
  it("按 8 像素网格取整", () => {
    expect(snapValue(11, true)).toBe(8);
    expect(snapValue(13, true)).toBe(16);
    expect(snapValue(11.4, false)).toBe(11.4);
  });

  it("任意两点都能得到正矩形", () => {
    expect(normalizeRect({ x: 10, y: 20 }, { x: 4, y: 8 })).toEqual({ x: 4, y: 8, w: 6, h: 12 });
  });

  it("相交判断不要求完全包含", () => {
    expect(intersects({ x: 0, y: 0, w: 50, h: 50 }, { x: 40, y: 40, w: 50, h: 50 })).toBe(true);
    expect(intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 40, y: 40, w: 10, h: 10 })).toBe(false);
  });
});

describe("缩放", () => {
  it("右下角拖动改宽高，左上角拖动同时改位置", () => {
    expect(resizeElement(rect, "se", { x: 360, y: 240 }, false)).toMatchObject({
      x: 100,
      y: 100,
      w: 260,
      h: 140,
    });
    expect(resizeElement(rect, "nw", { x: 60, y: 60 }, false)).toMatchObject({
      x: 60,
      y: 60,
      w: 240,
      h: 140,
    });
  });

  it("拖过头不翻转，停在最小尺寸", () => {
    const tiny = resizeElement(rect, "se", { x: 0, y: 0 }, false);
    expect(tiny.w).toBe(8);
    expect(tiny.h).toBe(8);
  });

  it("箭头只动被抓住的端点", () => {
    expect(resizeElement(arrow, "p2", { x: 200, y: 120 }, false)).toMatchObject({
      x: 0,
      y: 0,
      x2: 200,
      y2: 120,
    });
    expect(resizeElement(arrow, "p1", { x: 20, y: 30 }, false)).toMatchObject({
      x: 20,
      y: 30,
      x2: 100,
      y2: 50,
    });
  });
});

describe("移动与收尾", () => {
  it("移动箭头时两端一起走", () => {
    expect(moveBy(arrow, 10, -5)).toMatchObject({ x: 10, y: -5, x2: 110, y2: 45 });
  });

  it("点一下松手补成默认尺寸", () => {
    expect(finishDraw({ t: "rect", x: 0, y: 0, w: 0, h: 0 })).toMatchObject({ w: 120, h: 70 });
    expect(finishDraw({ t: "arrow", x: 0, y: 0, x2: 0, y2: 0 })).toMatchObject({ x2: 120, y2: 0 });
  });
});

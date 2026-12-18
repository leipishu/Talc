import { describe, expect, it } from "vitest";
import { cellRect, clampScale, dockAt, dockRect, stepScale } from "./toolbarDock";
import type { DockBox } from "./toolbarDock";

const BOX: DockBox = { left: 100, top: 50, right: 1100, bottom: 650, width: 1000, height: 600 };

describe("toolbarDock", () => {
  it("缩放夹回范围并保留两位小数", () => {
    expect(clampScale(0.5)).toBe(0.8);
    expect(clampScale(2)).toBe(1.3);
    expect(clampScale(1.234)).toBe(1.23);
  });

  it("滚轮向上放大、向下缩小，并对齐 0.05 的格点", () => {
    expect(stepScale(1, -100)).toBe(1.05);
    expect(stepScale(1, 100)).toBe(0.95);
    expect(stepScale(1.02, -100)).toBe(1.05);
    expect(stepScale(1.3, -100)).toBe(1.3);
    expect(stepScale(0.8, 100)).toBe(0.8);
  });

  it("靠边吸附：中间回顶部，四边各归各位", () => {
    expect(dockAt(600, 350, BOX)).toBe("top");
    expect(dockAt(150, 350, BOX)).toBe("left");
    expect(dockAt(1050, 350, BOX)).toBe("right");
    expect(dockAt(600, 600, BOX)).toBe("bottom");
  });

  it("角落同时命中时取相对距离最近的边", () => {
    expect(dockAt(120, 620, BOX)).toBe("left");
    expect(dockAt(140, 648, BOX)).toBe("bottom");
    expect(dockAt(1080, 620, BOX)).toBe("right");
  });

  it("预览矩形：顶部与底部居中，左右居中竖排", () => {
    expect(dockRect("top", BOX, 400, 36)).toEqual({ x: 400, y: 60, width: 400, height: 36 });
    expect(dockRect("bottom", BOX, 400, 36)).toEqual({ x: 400, y: 604, width: 400, height: 36 });
    expect(dockRect("left", BOX, 38, 500)).toEqual({ x: 110, y: 100, width: 38, height: 500 });
    expect(dockRect("right", BOX, 38, 500)).toEqual({ x: 1052, y: 100, width: 38, height: 500 });
  });

  it("吸附单格：横排取左侧一格，竖排取顶部一格", () => {
    const rect = { x: 400, y: 60, width: 400, height: 36 };
    expect(cellRect(rect, "top", 1)).toEqual({ x: 400, y: 60, width: 36, height: 36 });
    expect(cellRect(rect, "bottom", 1.2)).toEqual({ x: 400, y: 60, width: 43.2, height: 36 });
    const tall = { x: 110, y: 100, width: 38, height: 500 };
    expect(cellRect(tall, "left", 1)).toEqual({ x: 110, y: 100, width: 38, height: 36 });
  });
});

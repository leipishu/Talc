import { describe, expect, it } from "vitest";
import { placeTooltip } from "./tooltipPlace";

const viewport = { width: 1200, height: 800 };

function anchor(left: number, top: number, width = 24, height = 24) {
  return { left, top, width, height };
}

const tip = { width: 100, height: 26 };

describe("placeTooltip", () => {
  it("默认落在锚点正下方，水平居中", () => {
    const spot = placeTooltip({ anchor: anchor(600, 100), tip, viewport });
    expect(spot).toEqual({ left: 612, top: 132, side: "bottom" });
  });

  it("贴左边时夹到安全边距，不出视口", () => {
    const spot = placeTooltip({ anchor: anchor(0, 100), tip, viewport });
    expect(spot?.left).toBe(58);
  });

  it("贴右边时夹到安全边距，不出视口", () => {
    const spot = placeTooltip({ anchor: anchor(1180, 100), tip, viewport });
    expect(spot?.left).toBe(1142);
  });

  it("下方放不下时翻到锚点上方", () => {
    const spot = placeTooltip({ anchor: anchor(600, 760), tip, viewport });
    expect(spot).toEqual({ left: 612, top: 726, side: "top" });
  });

  it("上下都放不下时压进视口下边缘", () => {
    const spot = placeTooltip({
      anchor: anchor(600, 20),
      tip,
      viewport: { width: 1200, height: 60 },
    });
    expect(spot?.top).toBe(26);
  });

  it("量不到尺寸时不给落点（拖拽中被 display:none 压掉的情况）", () => {
    expect(placeTooltip({ anchor: anchor(600, 100), tip: { width: 0, height: 0 }, viewport })).toBe(
      null,
    );
  });
});

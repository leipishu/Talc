import { describe, expect, it } from "vitest";
import { merge } from "./grid";
import { gridFromRows } from "./gfm";
import {
  anchors,
  clampPoint,
  isSelected,
  moveSelection,
  rectOfSelection,
  rowSelection,
  single,
  step,
  tabTarget,
} from "./selection";

const base = gridFromRows(
  [
    ["a", "b", "c"],
    ["d", "e", "f"],
    ["g", "h", "i"],
  ],
  ["", "", ""],
);

/** 左上角 2×2 合并成一块：网格里 (0,0) 是锚点，(0,1)(1,0)(1,1) 被覆盖。 */
const merged = (() => {
  const next = merge(base, { r1: 0, r2: 1, c1: 0, c2: 1 });
  if (!next) throw new Error("合并失败");
  return next;
})();

describe("选择与导航", () => {
  it("方向键跳过被覆盖的槽位", () => {
    expect(step(merged, { row: 0, col: 0 }, "right")).toEqual({ row: 0, col: 2 });
    expect(step(merged, { row: 0, col: 0 }, "down")).toEqual({ row: 2, col: 0 });
    expect(step(merged, { row: 2, col: 2 }, "right")).toBeNull();
  });

  it("点在被覆盖的格子上归位到锚点", () => {
    expect(clampPoint(merged, { row: 1, col: 1 })).toEqual({ row: 0, col: 0 });
  });

  it("Tab 按阅读顺序走，不按 DOM 下标", () => {
    const list = anchors(merged).map((point) => `${point.row},${point.col}`);
    expect(list).toEqual(["0,0", "0,2", "1,2", "2,0", "2,1", "2,2"]);
    expect(tabTarget(merged, { row: 0, col: 0 }, true)).toEqual({ row: 0, col: 2 });
    expect(tabTarget(merged, { row: 2, col: 2 }, true)).toBeNull();
    expect(tabTarget(merged, { row: 0, col: 2 }, false)).toEqual({ row: 0, col: 0 });
  });

  it("Shift + 方向键只动 focus", () => {
    const start = single({ row: 0, col: 2 });
    const extended = moveSelection(base, start, "down", true);
    expect(extended.anchor).toEqual({ row: 0, col: 2 });
    expect(extended.focus).toEqual({ row: 1, col: 2 });
    expect(rectOfSelection(base, extended)).toEqual({ r1: 0, r2: 1, c1: 2, c2: 2 });
  });

  it("整行选择碰到跨行格时把整格带进来", () => {
    const selection = rowSelection(merged, 1);
    // 第 1 行里有 (0,0) 那个 rowspan=2 的格子，选区扩到整格，所以从第 0 行开始
    const rect = rectOfSelection(merged, selection);
    expect(rect).toEqual({ r1: 0, r2: 1, c1: 0, c2: 2 });
    // 扩到整格之后，(1,1) 这个被覆盖的槽位也算在选区内
    expect(isSelected(merged, rect, { row: 1, col: 1 })).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { blockIndexForLine, blockIndexForScroll } from "./scrollSync";

describe("滚动同步映射", () => {
  const blocks = [{ line: 3 }, { line: 6 }, { line: 10 }];

  it("编辑器行映射到起始行不大于它的最后一个块", () => {
    expect(blockIndexForLine(blocks, 1)).toBe(0);
    expect(blockIndexForLine(blocks, 4)).toBe(0);
    expect(blockIndexForLine(blocks, 7)).toBe(1);
    expect(blockIndexForLine(blocks, 11)).toBe(2);
    expect(blockIndexForLine(blocks, 99)).toBe(2);
    expect(blockIndexForLine([], 5)).toBe(0);
  });

  it("预览滚动位置映射到顶部已越过的最后一个块", () => {
    const tops = [0, 120, 300];
    expect(blockIndexForScroll(tops, 0)).toBe(0);
    expect(blockIndexForScroll(tops, 119)).toBe(0);
    expect(blockIndexForScroll(tops, 120)).toBe(1);
    expect(blockIndexForScroll(tops, 500)).toBe(2);
    expect(blockIndexForScroll([], 10)).toBe(0);
  });
});

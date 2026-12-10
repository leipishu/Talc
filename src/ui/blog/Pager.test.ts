import { describe, expect, it } from "vitest";
import { GAP, pageWindow } from "./pagerWindow";

describe("pageWindow", () => {
  it("页数少时全铺开", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(3, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it("页数多时只留首末与当前左右", () => {
    expect(pageWindow(1, 22)).toEqual([1, 2, GAP, 22]);
    expect(pageWindow(11, 22)).toEqual([1, GAP, 10, 11, 12, GAP, 22]);
    expect(pageWindow(22, 22)).toEqual([1, GAP, 21, 22]);
  });

  it("边界不越界", () => {
    expect(pageWindow(2, 22)).toEqual([1, 2, 3, GAP, 22]);
    expect(pageWindow(0, 0)).toEqual([]);
  });
});

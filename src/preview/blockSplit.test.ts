import { describe, expect, it } from "vitest";
import { blockSpans } from "./blockSplit";

const token = (level: number, nesting: number, map: [number, number] | null = null) => ({
  level,
  nesting,
  map,
});

describe("blockSpans", () => {
  it("每个顶层块独立成组，闭合与嵌套 token 归到同一块", () => {
    const tokens = [
      token(0, 1, [0, 1]), // paragraph_open
      token(1, 0), // inline
      token(0, -1), // paragraph_close
      token(0, 1, [2, 4]), // blockquote_open
      token(1, 1, [2, 4]), // paragraph_open
      token(2, 0), // inline
      token(1, -1), // paragraph_close
      token(0, -1), // blockquote_close
      token(0, 0, [5, 6]), // fence / hr 这类自闭合块
    ];
    expect(blockSpans(tokens, 3)).toEqual([
      { start: 0, end: 3, line: 3 },
      { start: 3, end: 8, line: 5 },
      { start: 8, end: 9, line: 8 },
    ]);
  });

  it("没有 map 的块沿用上一块起始行；空 token 流返回空数组", () => {
    expect(blockSpans([token(0, 0, [4, 5]), token(0, 0, null)], 0).map((s) => s.line)).toEqual([
      4, 4,
    ]);
    expect(blockSpans([], 0)).toEqual([]);
  });
});

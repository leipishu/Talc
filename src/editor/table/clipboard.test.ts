import { describe, expect, it } from "vitest";
import { fillDown, fillRight, matrixOf, parseTsv, pasteMatrix, tsvOf } from "./clipboard";
import { parseGfm } from "./gfm";
import type { TableGrid } from "./grid";

function gridOf(source: string): TableGrid {
  const grid = parseGfm(source);
  if (!grid) throw new Error("bad table");
  return grid;
}

const SAMPLE = "| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |\n";

describe("table clipboard", () => {
  it("extracts a rectangle as a matrix and TSV", () => {
    const grid = gridOf(SAMPLE);
    const matrix = matrixOf(grid, { r1: 0, r2: 2, c1: 0, c2: 1 });
    expect(matrix).toEqual([
      ["A", "B"],
      ["1", "2"],
      ["3", "4"],
    ]);
    expect(tsvOf(matrix)).toBe("A\tB\n1\t2\n3\t4");
  });

  it("parses TSV with quotes, tabs and trailing newline", () => {
    expect(parseTsv("a\tb\n1\t2\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(parseTsv('"a\tb"\t"say ""hi"""\n')).toEqual([["a\tb", 'say "hi"']]);
    expect(parseTsv("x\ny")).toEqual([["x"], ["y"]]);
  });

  it("pastes a matrix and expands rows and columns", () => {
    const grid = gridOf(SAMPLE);
    const result = pasteMatrix(grid, { row: 2, col: 0 }, [
      ["a", "b", "c"],
      ["d", "e", "f"],
    ]);
    expect(result.grid.rows.length).toBe(4);
    expect(result.grid.align.length).toBe(3);
    expect(result.grid.rows[1]).toEqual(["1", "2", ""]);
    expect(result.grid.rows[2]).toEqual(["a", "b", "c"]);
    expect(result.grid.rows[3]).toEqual(["d", "e", "f"]);
    expect(result.rect).toEqual({ r1: 2, r2: 3, c1: 0, c2: 2 });
  });

  it("fills down and right", () => {
    const grid = gridOf(SAMPLE);
    const down = fillDown(grid, { r1: 1, r2: 2, c1: 0, c2: 1 });
    expect(down?.rows[2]).toEqual(["1", "2"]);
    const right = fillRight(grid, { r1: 1, r2: 2, c1: 0, c2: 1 });
    expect(right?.rows[1]).toEqual(["1", "1"]);
    expect(right?.rows[2]).toEqual(["3", "3"]);
    expect(fillDown(grid, { r1: 0, r2: 0, c1: 0, c2: 0 })).toBeNull();
  });
});

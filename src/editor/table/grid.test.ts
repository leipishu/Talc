import { describe, expect, it } from "vitest";
import { anchorOf, expandRect, gridSignature, merge, normalize, rectOf, split } from "./grid";
import { deleteCol, deleteRow, insertCol, insertRow, moveRow, toggleHeader } from "./gridOps";
import { gridFromRows, parseGfm, serializeGfm } from "./gfm";
import type { CellSpan, TableGrid } from "./grid";

function gridOf(rows: string[][]): TableGrid {
  return gridFromRows(
    rows,
    rows[0].map(() => ""),
  );
}

/** 锚点覆盖的槽位必须全是 null，且不能越界。 */
function assertCovered(grid: TableGrid, row: number, col: number, span: CellSpan): void {
  for (let dr = 0; dr < span.rowspan; dr++) {
    for (let dc = 0; dc < span.colspan; dc++) {
      if (dr === 0 && dc === 0) continue;
      expect(grid.spans[row + dr][col + dc]).toBeNull();
    }
  }
}

/** 网格自洽：跨度不越界、覆盖槽位没有文本、每个槽位恰好一个主人。 */
function assertValid(grid: TableGrid): void {
  const width = grid.align.length;
  for (let row = 0; row < grid.rows.length; row++) {
    expect(grid.rows[row]).toHaveLength(width);
    expect(grid.spans[row]).toHaveLength(width);
    for (let col = 0; col < width; col++) {
      const span = grid.spans[row][col];
      if (!span) {
        expect(grid.rows[row][col]).toBe("");
        continue;
      }
      expect(row + span.rowspan).toBeLessThanOrEqual(grid.rows.length);
      expect(col + span.colspan).toBeLessThanOrEqual(width);
      assertCovered(grid, row, col, span);
    }
  }
}

describe("网格内核：几何", () => {
  it("被覆盖的槽位归位到锚点", () => {
    const base = gridOf([
      ["a", "b"],
      ["c", "d"],
    ]);
    const merged = merge(base, { r1: 0, r2: 1, c1: 0, c2: 0 });
    if (!merged) throw new Error("合并失败");
    assertValid(merged);
    expect(anchorOf(merged, { row: 1, col: 0 })).toEqual({ row: 0, col: 0 });
    expect(rectOf(merged, { row: 1, col: 0 })).toEqual({ r1: 0, r2: 1, c1: 0, c2: 0 });
  });

  it("合并保留全部文本", () => {
    const base = gridOf([
      ["a", "b"],
      ["c", "d"],
    ]);
    const merged = merge(base, { r1: 0, r2: 1, c1: 0, c2: 1 });
    expect(merged?.rows[0][0]).toBe("a b c d");
  });

  it("选区只压到半个跨格时自动扩张", () => {
    const base = gridOf([
      ["a", "b", "c"],
      ["d", "e", "f"],
    ]);
    const merged = merge(base, { r1: 0, r2: 1, c1: 0, c2: 0 });
    if (!merged) throw new Error("合并失败");
    // 选区只碰到跨行格的下半截，扩张后要把它整个包进来
    expect(expandRect(merged, { r1: 1, r2: 1, c1: 0, c2: 1 })).toEqual({
      r1: 0,
      r2: 1,
      c1: 0,
      c2: 1,
    });
  });

  it("拆分还原成独立空格", () => {
    const base = gridOf([
      ["a", "b"],
      ["c", "d"],
    ]);
    const merged = merge(base, { r1: 0, r2: 1, c1: 0, c2: 1 });
    if (!merged) throw new Error("合并失败");
    const back = split(merged, { row: 0, col: 0 });
    if (!back) throw new Error("拆分失败");
    assertValid(back);
    expect(back.rows).toEqual([
      ["a b c d", ""],
      ["", ""],
    ]);
  });
});

describe("网格内核：行列增删", () => {
  it("插行时纵向合并格延长，几何仍然自洽", () => {
    const base = gridOf([
      ["a", "b"],
      ["c", "d"],
    ]);
    const merged = merge(base, { r1: 0, r2: 1, c1: 0, c2: 0 });
    if (!merged) throw new Error("合并失败");
    const grown = insertRow(merged, 1);
    assertValid(grown);
    expect(grown.rows).toHaveLength(3);
    expect(grown.spans[0][0]).toEqual({ rowspan: 3, colspan: 1 });
  });

  it("删行时跨行格少一行，文本不丢", () => {
    const base = gridOf([
      ["a", "b"],
      ["c", "d"],
      ["e", "f"],
    ]);
    const merged = merge(base, { r1: 0, r2: 1, c1: 0, c2: 0 });
    if (!merged) throw new Error("合并失败");
    const shrunk = deleteRow(merged, 0);
    assertValid(shrunk);
    // 文本从被删的锚点行下移到第一行
    expect(shrunk.rows[0][0]).toBe("a c");
    expect(shrunk.rows).toHaveLength(2);
  });

  it("插列时横向合并格延长", () => {
    const base = gridOf([
      ["a", "b"],
      ["c", "d"],
    ]);
    const merged = merge(base, { r1: 0, r2: 0, c1: 0, c2: 1 });
    if (!merged) throw new Error("合并失败");
    const grown = insertCol(merged, 1);
    assertValid(grown);
    expect(grown.spans[0][0]).toEqual({ rowspan: 1, colspan: 3 });
    expect(grown.align).toHaveLength(3);
  });

  it("删列时横向合并格少一列", () => {
    const base = gridOf([
      ["a", "b", "c"],
      ["d", "e", "f"],
    ]);
    const merged = merge(base, { r1: 0, r2: 0, c1: 0, c2: 2 });
    if (!merged) throw new Error("合并失败");
    const shrunk = deleteCol(merged, 1);
    assertValid(shrunk);
    expect(shrunk.align).toHaveLength(2);
    expect(shrunk.spans[0][0]).toEqual({ rowspan: 1, colspan: 2 });
  });
});

describe("网格内核：行列操作", () => {
  it("有纵向合并时拒绝整行移动", () => {
    const base = gridOf([
      ["a", "b"],
      ["c", "d"],
    ]);
    const merged = merge(base, { r1: 0, r2: 1, c1: 0, c2: 0 });
    if (!merged) throw new Error("合并失败");
    expect(moveRow(merged, 0, 1)).toBeNull();
  });
});

describe("网格内核：序列化与兜底", () => {
  it("表头可以关掉，GFM 就写不出来了", () => {
    const base = gridOf([["a", "b"]]);
    const off = toggleHeader(base);
    expect(off.header).toBe(false);
    expect(serializeGfm(off)).toBeNull();
  });

  it("GFM 往返：对齐与内容都保留", () => {
    const source = "| a | b |\n| :--- | ---: |\n| 1 | 2 |";
    const grid = parseGfm(source);
    if (!grid) throw new Error("解析失败");
    expect(grid.header).toBe(true);
    expect(serializeGfm(grid)).toBe(source);
  });

  it("归一化会补上没有主人的孤儿槽位", () => {
    const broken: TableGrid = {
      rows: [
        ["a", "b"],
        ["", "d"],
      ],
      align: ["", ""],
      spans: [
        [{ rowspan: 1, colspan: 2 }, null],
        [null, { rowspan: 1, colspan: 1 }],
      ],
      header: true,
    };
    const fixed = normalize(broken);
    assertValid(fixed);
    expect(fixed.spans[1][0]).toEqual({ rowspan: 1, colspan: 1 });
  });

  it("指纹区分结构，用于重建后的焦点恢复", () => {
    const a = gridOf([["x"]]);
    expect(gridSignature(a)).not.toBe(gridSignature(toggleHeader(a)));
  });
});

/** 网格的行列操作：插入、删除、移动、对齐、表头。
 *
 *  这里每一个函数都要守住 `grid.ts` 的三条不变量（矩形、覆盖不越界、
 *  文本只在锚点上）。几何算错的表现很隐蔽——表格不报错，只是从某一行开始整体错位，
 *  所以出口统一过 `normalize()`。 */

import { cloneGrid, emptySpan, normalize, widthOf } from "./grid";
import type { TableGrid } from "./grid";

function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(value, max));
}

/** 在第 `at` 行前插入一行。跨过插入线的纵向合并格延长一行——
 *  Word 也是延长而不是把合并格切开。 */
export function insertRow(grid: TableGrid, at: number): TableGrid {
  const width = widthOf(grid);
  const row = clamp(at, grid.rows.length);
  const next = cloneGrid(grid);

  next.rows.splice(
    row,
    0,
    Array.from({ length: width }, () => ""),
  );
  next.spans.splice(
    row,
    0,
    Array.from({ length: width }, () => emptySpan()),
  );

  for (let r = 0; r < row; r++) {
    for (let c = 0; c < width; c++) {
      const span = next.spans[r][c];
      if (!span || span.rowspan <= 1 || r + span.rowspan <= row) continue;
      span.rowspan += 1;
      for (let dc = 0; dc < span.colspan; dc++) next.spans[row][c + dc] = null;
    }
  }
  return normalize(next);
}

/** 删除第 `at` 行。锚点正好在这行、且向下跨行的格子把文本移到下一行，
 *  剩下的槽位还原成独立格子；跨过这行的格子少一行。 */
export function deleteRow(grid: TableGrid, at: number): TableGrid {
  if (grid.rows.length <= 1) return grid;
  const width = widthOf(grid);
  const row = clamp(at, grid.rows.length - 1);
  const next = cloneGrid(grid);

  for (let c = 0; c < width; c++) {
    const span = grid.spans[row][c];
    if (!span || span.rowspan <= 1) continue;
    next.rows[row + 1][c] = grid.rows[row][c];
  }

  next.rows.splice(row, 1);
  next.spans.splice(row, 1);

  for (let r = 0; r < next.rows.length; r++) {
    for (let c = 0; c < width; c++) {
      const span = next.spans[r][c];
      if (!span || r >= row) continue;
      if (r + span.rowspan > row) span.rowspan -= 1;
    }
  }
  return normalize(next);
}

/** 在第 `at` 列前插入一列，横向合并格延长一列。 */
export function insertCol(grid: TableGrid, at: number): TableGrid {
  const width = widthOf(grid);
  const col = clamp(at, width);
  const next = cloneGrid(grid);

  next.align.splice(col, 0, "");
  next.rows.forEach((cells, r) => {
    cells.splice(col, 0, "");
    next.spans[r].splice(col, 0, emptySpan());
  });

  for (let r = 0; r < next.rows.length; r++) {
    for (let c = 0; c < col; c++) {
      const span = next.spans[r][c];
      if (!span || span.colspan <= 1 || c + span.colspan <= col) continue;
      span.colspan += 1;
      next.spans[r][col] = null;
    }
  }
  return normalize(next);
}

/** 删除第 `at` 列，横向合并格少一列；文本留在剩余格子的最左侧。 */
export function deleteCol(grid: TableGrid, at: number): TableGrid {
  const width = widthOf(grid);
  if (width <= 1) return grid;
  const col = clamp(at, width - 1);
  const next = cloneGrid(grid);

  next.rows.forEach((cells, r) => {
    const span = grid.spans[r][col];
    if (span && span.colspan > 1 && col + 1 < cells.length) {
      cells[col + 1] = cells[col];
    }
    cells.splice(col, 1);
    next.spans[r].splice(col, 1);
  });
  next.align.splice(col, 1);

  for (let r = 0; r < next.rows.length; r++) {
    for (let c = 0; c < next.align.length; c++) {
      const span = next.spans[r][c];
      if (!span || c >= col) continue;
      if (c + span.colspan > col) span.colspan -= 1;
    }
  }
  return normalize(next);
}

/** 整行上移 / 下移。行里有纵向合并格时拒绝——那种搬法没有确定的语义。 */
export function moveRow(grid: TableGrid, from: number, to: number): TableGrid | null {
  if (grid.spans.some((row) => row.some((span) => span !== null && span.rowspan > 1))) return null;
  if (from === to || from < 0 || to < 0) return null;
  if (from >= grid.rows.length || to >= grid.rows.length) return null;

  const next = cloneGrid(grid);
  const [cells] = next.rows.splice(from, 1);
  const [spans] = next.spans.splice(from, 1);
  next.rows.splice(to, 0, cells);
  next.spans.splice(to, 0, spans);
  return next;
}

export function setAlign(grid: TableGrid, col: number, value: string): TableGrid {
  const next = cloneGrid(grid);
  if (col >= 0 && col < next.align.length) next.align[col] = value;
  return next;
}

export function toggleHeader(grid: TableGrid): TableGrid {
  return { ...cloneGrid(grid), header: !grid.header };
}

/** 写入单元格文本。被覆盖的槽位自动归位到锚点。 */
export function setText(grid: TableGrid, row: number, col: number, text: string): TableGrid {
  const next = cloneGrid(grid);
  if (!next.rows[row] || next.spans[row]?.[col] === null) return next;
  next.rows[row][col] = text;
  return next;
}

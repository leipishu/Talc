/** 表格范围操作：矩形 ⇄ TSV / 矩阵、多格粘贴、向下/向右填充。
 *
 *  全部是纯函数：单元格文本仍是 Markdown 源码，行内格式随文本一起搬运，
 *  写回文档由 session 统一处理。 */

import { cloneGrid, widthOf } from "./grid";
import { insertCol, insertRow } from "./gridOps";
import type { TableGrid, TablePoint, TableRect } from "./grid";

/** 选区矩形里的可见内容，被合并覆盖的槽位留空串（与 Excel 的可见网格一致）。 */
export function matrixOf(grid: TableGrid, rect: TableRect): string[][] {
  const out: string[][] = [];
  for (let row = rect.r1; row <= rect.r2; row++) {
    const cells: string[] = [];
    for (let col = rect.c1; col <= rect.c2; col++) {
      cells.push(grid.spans[row]?.[col] ? (grid.rows[row]?.[col] ?? "") : "");
    }
    out.push(cells);
  }
  return out;
}

function escapeField(value: string): string {
  if (/[\t\n\r"]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/** 矩阵 → TSV（Excel / Sheets 可直接粘贴）。 */
export function tsvOf(matrix: string[][]): string {
  return matrix.map((row) => row.map(escapeField).join("\t")).join("\n");
}

/** TSV → 矩阵：支持引号包裹、双引号转义与引号内换行；单元格内换行压成空格。 */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const source = text.replace(/\r\n?/g, "\n");

  const endField = () => {
    row.push(field.replace(/\s*\n\s*/g, " "));
    field = "";
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field.length === 0) quoted = true;
    else if (ch === "\t") endField();
    else if (ch === "\n") endRow();
    else field += ch;
  }
  if (field.length > 0 || row.length > 0) endRow();

  // Excel 复制时末尾带一个换行，解析出来会多一行空行
  if (rows.length > 1 && rows[rows.length - 1].every((cell) => cell === "")) rows.pop();
  return rows.length > 0 ? rows : [[""]];
}

/** 把矩阵贴进从 `at` 开始的区域：越界自动补行列，覆盖槽位跳过。 */
export function pasteMatrix(
  grid: TableGrid,
  at: TablePoint,
  matrix: string[][],
): { grid: TableGrid; rect: TableRect } {
  const height = matrix.length;
  const width = Math.max(1, ...matrix.map((row) => row.length));
  let next = grid;
  while (next.rows.length < at.row + height) next = insertRow(next, next.rows.length);
  while (widthOf(next) < at.col + width) next = insertCol(next, widthOf(next));
  next = cloneGrid(next);

  for (let r = 0; r < height; r += 1) {
    for (let c = 0; c < width; c += 1) {
      const row = at.row + r;
      const col = at.col + c;
      if (next.spans[row]?.[col] === null) continue;
      next.rows[row][col] = matrix[r]?.[c] ?? "";
    }
  }
  return {
    grid: next,
    rect: {
      r1: at.row,
      r2: Math.min(at.row + height - 1, next.rows.length - 1),
      c1: at.col,
      c2: Math.min(at.col + width - 1, widthOf(next) - 1),
    },
  };
}

function copyCell(grid: TableGrid, next: TableGrid, row: number, col: number, text: string): void {
  if (next.spans[row]?.[col] === null) return;
  if (grid.spans[row]?.[col] === null) return;
  next.rows[row][col] = text;
}

/** Ctrl+D：多行选区用首行向下填；单行选区从上一行复制。 */
export function fillDown(grid: TableGrid, rect: TableRect): TableGrid | null {
  if (rect.r2 === rect.r1 && rect.r1 === 0) return null;
  const next = cloneGrid(grid);
  const sourceRow = rect.r2 === rect.r1 ? rect.r1 - 1 : rect.r1;
  for (let row = rect.r1 === rect.r2 ? rect.r1 : rect.r1 + 1; row <= rect.r2; row += 1) {
    for (let col = rect.c1; col <= rect.c2; col += 1) {
      const value = grid.rows[sourceRow]?.[col] ?? "";
      copyCell(grid, next, row, col, value);
    }
  }
  return next;
}

/** Ctrl+R：多列选区用首列向右填；单列选区从左侧列复制。 */
export function fillRight(grid: TableGrid, rect: TableRect): TableGrid | null {
  if (rect.c2 === rect.c1 && rect.c1 === 0) return null;
  const next = cloneGrid(grid);
  const sourceCol = rect.c2 === rect.c1 ? rect.c1 - 1 : rect.c1;
  for (let col = rect.c1 === rect.c2 ? rect.c1 : rect.c1 + 1; col <= rect.c2; col += 1) {
    for (let row = rect.r1; row <= rect.r2; row += 1) {
      const value = grid.rows[row]?.[sourceCol] ?? "";
      copyCell(grid, next, row, col, value);
    }
  }
  return next;
}

/** GFM 表格 ⇄ 网格。
 *
 *  `| a | b |` 表达不了跨行跨列，所以这里只有"无跨度"的那一半：
 *  `serializeGfm()` 遇到跨度就返回 `null`，由调用方决定转成 HTML（见 `commands.ts`）。 */

import { escapeCell, splitRow } from "../tableText";
import { emptySpan, hasSpans, normalize, widthOf } from "./grid";
import type { TableGrid } from "./grid";

/** 无跨度的行列视图。导出（xlsx）与旧接口要的就是这个。 */
export interface TableData {
  rows: string[][];
  align: string[];
}

/** 把 GFM 表格源码解析成网格。分隔行不合法就返回 null。 */
export function parseGfm(source: string): TableGrid | null {
  const lines = source.split("\n").filter((line) => line.trim().length > 0);
  if (lines.length < 2) return null;

  const head = splitRow(lines[0]);
  const delimiter = splitRow(lines[1]);
  if (head.length === 0 || delimiter.length !== head.length) return null;
  if (!delimiter.every((cell) => /^:?-{1,}:?$/.test(cell))) return null;

  const align = delimiter.map((cell) => {
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    if (left) return "left";
    return "";
  });

  const rows = [head, ...lines.slice(2).map(splitRow)];
  return normalize({
    rows,
    align,
    spans: rows.map((row) => row.map(() => emptySpan())),
    header: true,
  });
}

/** 网格 → GFM 源码。有跨度就写不出来，返回 null。 */
export function serializeGfm(grid: TableGrid): string | null {
  if (hasSpans(grid) || !grid.header) return null;

  const width = widthOf(grid);
  const pad = (cells: string[]) => Array.from({ length: width }, (_, index) => cells[index] ?? "");
  const line = (cells: string[]) => `| ${pad(cells).map(escapeCell).join(" | ")} |`;
  const delimiter = Array.from({ length: width }, (_, index) => {
    const item = grid.align[index] ?? "";
    if (item === "center") return ":---:";
    if (item === "right") return "---:";
    if (item === "left") return ":---";
    return "---";
  });

  return [line(grid.rows[0] ?? []), line(delimiter), ...grid.rows.slice(1).map(line)].join("\n");
}

/** 行列 + 对齐 → 全 1×1 的网格。 */
export function gridFromRows(rows: string[][], align: string[]): TableGrid {
  return normalize({
    rows: rows.map((row) => row.slice()),
    align: align.slice(),
    spans: rows.map((row) => row.map(() => emptySpan())),
    header: true,
  });
}

/** 网格 → 无跨度视图。导出 xlsx 时用；跨度的内容只取锚点。 */
export function tableDataOf(grid: TableGrid): TableData {
  return { rows: grid.rows.map((row) => row.slice()), align: grid.align.slice() };
}

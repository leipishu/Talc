/** 命令层：网格 + 选择 → 新网格 + 新选择。
 *
 *  工具条、右键菜单、键盘都调这一层，不允许各自算一遍几何——
 *  那样"按钮合并的区域"和"高亮显示的区域"迟早对不上。
 *
 *  每个命令都要给出操作后焦点落在哪一格：结构一改 widget 会重建，
 *  没有明确的落点，用户的光标就会跳回表格开头。 */

import { anchorOf, cloneGrid, merge, split } from "./grid";
import {
  deleteCol,
  deleteRow,
  insertCol,
  insertRow,
  moveRow,
  setAlign,
  toggleHeader,
} from "./gridOps";
import { rectOfSelection, single } from "./selection";
import { fillDown, fillRight } from "./clipboard";
import type { TableSelection } from "./selection";
import type { TableGrid, TablePoint, TableRect } from "./grid";

export type TableCommand =
  | "merge"
  | "split"
  | "rowAbove"
  | "rowBelow"
  | "colLeft"
  | "colRight"
  | "deleteRow"
  | "deleteCol"
  | "align"
  | "header"
  | "rowUp"
  | "rowDown"
  | "clear"
  | "fillDown"
  | "fillRight";

export interface CommandResult {
  grid: TableGrid;
  selection: TableSelection;
}

const ALIGN_CYCLE = ["", "left", "center", "right"];

function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(value, max));
}

/** 合并 / 拆分 / 清空：改内容，几何交给 `grid.ts`。 */
function contentCommand(
  grid: TableGrid,
  rect: TableRect,
  command: TableCommand,
): CommandResult | null {
  const at: TablePoint = { row: rect.r1, col: rect.c1 };
  if (command === "merge") {
    const next = merge(grid, rect);
    return next ? { grid: next, selection: single(at) } : null;
  }
  if (command === "split") {
    const next = split(grid, anchorOf(grid, at));
    return next ? { grid: next, selection: single(at) } : null;
  }
  if (command === "clear") {
    if (rect.r1 === rect.r2 && rect.c1 === rect.c2) return null;
    const next = cloneGrid(grid);
    for (let row = rect.r1; row <= rect.r2; row++) {
      for (let col = rect.c1; col <= rect.c2; col++) {
        if (next.spans[row]?.[col]) next.rows[row][col] = "";
      }
    }
    return { grid: next, selection: single(at) };
  }
  return null;
}

/** 插入：行/列各两个方向。 */
function insertCommand(
  grid: TableGrid,
  rect: TableRect,
  command: TableCommand,
  anchor: TablePoint,
): CommandResult | null {
  if (command === "rowAbove") {
    return { grid: insertRow(grid, rect.r1), selection: single({ row: rect.r1, col: anchor.col }) };
  }
  if (command === "rowBelow") {
    const at = rect.r2 + 1;
    return { grid: insertRow(grid, at), selection: single({ row: at, col: anchor.col }) };
  }
  if (command === "colLeft") {
    return { grid: insertCol(grid, rect.c1), selection: single({ row: anchor.row, col: rect.c1 }) };
  }
  if (command === "colRight") {
    const at = rect.c2 + 1;
    return { grid: insertCol(grid, at), selection: single({ row: anchor.row, col: at }) };
  }
  return null;
}

/** 删除多行 / 多列：从后往前删，序号才不会在删除过程中失效。 */
function removeCommand(
  grid: TableGrid,
  rect: TableRect,
  anchor: TablePoint,
  command: TableCommand,
): CommandResult | null {
  if (command !== "deleteRow" && command !== "deleteCol") return null;

  const rows = command === "deleteRow";
  let next = grid;
  for (let at = rows ? rect.r2 : rect.c2; at >= (rows ? rect.r1 : rect.c1); at--) {
    if (rows ? next.rows.length <= 1 : next.align.length <= 1) break;
    next = rows ? deleteRow(next, at) : deleteCol(next, at);
  }
  if (next === grid) return null;

  const selection = rows
    ? single({ row: clamp(rect.r1, next.rows.length - 1), col: anchor.col })
    : single({ row: anchor.row, col: clamp(rect.c1, next.align.length - 1) });
  return { grid: next, selection };
}

function miscCommand(
  grid: TableGrid,
  selection: TableSelection,
  rect: TableRect,
  anchor: TablePoint,
  command: TableCommand,
): CommandResult | null {
  if (command === "align") {
    const current = ALIGN_CYCLE.indexOf(grid.align[anchor.col] ?? "");
    const value = ALIGN_CYCLE[(current + 1) % ALIGN_CYCLE.length];
    return { grid: setAlign(grid, anchor.col, value), selection };
  }
  if (command === "header") return { grid: toggleHeader(grid), selection };
  if (command === "fillDown" || command === "fillRight") {
    const next = command === "fillDown" ? fillDown(grid, rect) : fillRight(grid, rect);
    return next ? { grid: next, selection } : null;
  }
  if (command === "rowUp" || command === "rowDown") {
    const to = command === "rowUp" ? rect.r1 - 1 : rect.r1 + 1;
    const next = moveRow(grid, rect.r1, to);
    return next ? { grid: next, selection: single({ row: to, col: anchor.col }) } : null;
  }
  return null;
}

/** 执行命令。返回 null 表示这次操作不成立（比如单格合并、最后一列再删）。 */
export function runCommand(
  grid: TableGrid,
  selection: TableSelection,
  command: TableCommand,
): CommandResult | null {
  const rect = rectOfSelection(grid, selection);
  const anchor = anchorOf(grid, selection.focus);
  return (
    contentCommand(grid, rect, command) ??
    insertCommand(grid, rect, command, anchor) ??
    removeCommand(grid, rect, anchor, command) ??
    miscCommand(grid, selection, rect, anchor, command)
  );
}

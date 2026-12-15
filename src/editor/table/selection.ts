/** 选择：网格坐标 + 矩形，全部是纯函数。
 *
 *  以前拖选靠给单元格加 `.is-sel` 类，结构一改 widget 重建、选择就没了；
 *  键盘跳转用 `rowIndex × columns + cellIndex` 算线性位置，遇到 `rowspan` 必错。
 *  这里把选择放进模型：谁选中了哪几格是数据，不是 DOM 上的装饰。 */

import { anchorOf, expandRect, widthOf } from "./grid";
import type { TableGrid, TablePoint, TableRect } from "./grid";

export type SelectKind = "cells" | "row" | "col" | "all";

export interface TableSelection {
  anchor: TablePoint;
  focus: TablePoint;
  kind: SelectKind;
}

export type Direction = "up" | "down" | "left" | "right";

export function single(point: TablePoint): TableSelection {
  return { anchor: point, focus: point, kind: "cells" };
}

export function clampPoint(grid: TableGrid, point: TablePoint): TablePoint {
  const row = Math.max(0, Math.min(point.row, grid.rows.length - 1));
  const col = Math.max(0, Math.min(point.col, widthOf(grid) - 1));
  return anchorOf(grid, { row, col });
}

/** 沿方向找下一个**锚点**。被覆盖的槽位跳过，走到边界返回 null。 */
export function step(grid: TableGrid, point: TablePoint, dir: Direction): TablePoint | null {
  const width = widthOf(grid);
  const start = anchorOf(grid, point);

  if (dir === "left" || dir === "right") {
    const delta = dir === "right" ? 1 : -1;
    for (let col = start.col + delta; col >= 0 && col < width; col += delta) {
      if (grid.spans[start.row]?.[col]) return { row: start.row, col };
    }
    return null;
  }

  const delta = dir === "down" ? 1 : -1;
  for (let row = start.row + delta; row >= 0 && row < grid.rows.length; row += delta) {
    if (grid.spans[row]?.[start.col]) return { row, col: start.col };
  }
  return null;
}

/** 方向键移动选择。`extend` 为真时只动 focus（Shift + 方向键）。 */
export function moveSelection(
  grid: TableGrid,
  selection: TableSelection,
  dir: Direction,
  extend: boolean,
): TableSelection {
  const next = step(grid, selection.focus, dir);
  if (!next) return selection;
  if (extend) return { ...selection, focus: next, kind: "cells" };
  return single(next);
}

/** 按阅读顺序排好的锚点列表，`Tab` 导航与偏移量都靠它。 */
export function anchors(grid: TableGrid): TablePoint[] {
  const list: TablePoint[] = [];
  for (let row = 0; row < grid.rows.length; row++) {
    for (let col = 0; col < widthOf(grid); col++) {
      if (grid.spans[row]?.[col]) list.push({ row, col });
    }
  }
  return list;
}

/** `Tab` / `Shift+Tab` 的目标。到头返回 null，由调用方决定追加一行还是绕回。 */
export function tabTarget(grid: TableGrid, point: TablePoint, forward: boolean): TablePoint | null {
  const list = anchors(grid);
  const at = list.findIndex((item) => item.row === point.row && item.col === point.col);
  const next = at < 0 ? 0 : at + (forward ? 1 : -1);
  return list[next] ?? null;
}

export function rowSelection(grid: TableGrid, row: number): TableSelection {
  const at = Math.max(0, Math.min(row, grid.rows.length - 1));
  return { anchor: { row: at, col: 0 }, focus: { row: at, col: widthOf(grid) - 1 }, kind: "row" };
}

export function colSelection(grid: TableGrid, col: number): TableSelection {
  const at = Math.max(0, Math.min(col, widthOf(grid) - 1));
  return {
    anchor: { row: 0, col: at },
    focus: { row: grid.rows.length - 1, col: at },
    kind: "col",
  };
}

export function allSelection(grid: TableGrid): TableSelection {
  return {
    anchor: { row: 0, col: 0 },
    focus: { row: grid.rows.length - 1, col: widthOf(grid) - 1 },
    kind: "all",
  };
}

/** 选择覆盖的矩形。整行 / 整列 / 全表按 kind 摊开。
 *
 *  出口统一扩到整格：选区压到合并格的一半时，格子整个进来。
 *  否则画出来是"半个格子"，命令层也会拿到一个切开的区域。 */
export function rectOfSelection(grid: TableGrid, selection: TableSelection): TableRect {
  return expandRect(grid, rawRect(grid, selection));
}

function rawRect(grid: TableGrid, selection: TableSelection): TableRect {
  if (selection.kind === "all") {
    return { r1: 0, r2: grid.rows.length - 1, c1: 0, c2: widthOf(grid) - 1 };
  }
  const { anchor, focus } = selection;
  if (selection.kind === "row") {
    return {
      r1: Math.min(anchor.row, focus.row),
      r2: Math.max(anchor.row, focus.row),
      c1: 0,
      c2: widthOf(grid) - 1,
    };
  }
  if (selection.kind === "col") {
    return {
      r1: 0,
      r2: grid.rows.length - 1,
      c1: Math.min(anchor.col, focus.col),
      c2: Math.max(anchor.col, focus.col),
    };
  }
  return {
    r1: Math.min(anchor.row, focus.row),
    r2: Math.max(anchor.row, focus.row),
    c1: Math.min(anchor.col, focus.col),
    c2: Math.max(anchor.col, focus.col),
  };
}

/** 一格是不是在选区里。被覆盖的槽位按它的锚点算，选区边界才不会画歪。 */
export function isSelected(grid: TableGrid, rect: TableRect, point: TablePoint): boolean {
  const anchor = anchorOf(grid, point);
  return (
    anchor.row >= rect.r1 && anchor.row <= rect.r2 && anchor.col >= rect.c1 && anchor.col <= rect.c2
  );
}

export function selectionSize(grid: TableGrid, selection: TableSelection): number {
  const rect = rectOfSelection(grid, selection);
  let count = 0;
  for (let row = rect.r1; row <= rect.r2; row++) {
    for (let col = rect.c1; col <= rect.c2; col++) if (grid.spans[row]?.[col]) count++;
  }
  return count;
}

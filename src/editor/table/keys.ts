/** 表格键盘：网格导航、范围选择、填充与格内编辑的边界。
 *
 *  单格是编辑态（光标在文字里）；多格/整行整列是选择态：
 *  方向键移动活动格，Shift + 方向键扩选，直接输入会清空选区并把字符写进活动格。
 *  与 Excel 一致，`Ctrl+D` / `Ctrl+R` 向下 / 向右填充。 */

import { redo, undo } from "@codemirror/commands";
import { anchorOf, cloneGrid } from "./grid";
import { applyCommand, commit, paint, rememberFocus } from "./session";
import type { TableCtx } from "./session";
import {
  caretOffset,
  cellAt,
  cellFrom,
  cellsOf,
  pointOf,
  readGrid,
  setCaret,
  textOf,
} from "./cells";
import { moveSelection, rectOfSelection, single, step, tabTarget } from "./selection";
import type { Direction, TableSelection } from "./selection";
import type { TablePoint, TableRect } from "./grid";
import { isImeKey } from "../../app/ime";

const ARROWS: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

function hasRange(ctx: TableCtx): boolean {
  const rect = ctx.selection;
  return (
    rect.kind !== "cells" ||
    rect.anchor.row !== rect.focus.row ||
    rect.anchor.col !== rect.focus.col
  );
}

/** `Tab` 到最后一格时补一行，和 Word 一样；反向到第一格就停在第一格。 */
function tab(ctx: TableCtx, point: TablePoint, forward: boolean): void {
  const target = tabTarget(ctx.grid, point, forward);
  if (target) {
    commitThen(ctx, target, 0);
    return;
  }
  if (!forward) {
    commitThen(ctx, { row: 0, col: 0 }, 0);
    return;
  }
  const last = ctx.grid.rows.length - 1;
  ctx.selection = single({ row: last, col: point.col });
  applyCommand(ctx, "rowBelow");
}

/** 先把当前格写回，再让重建后的 widget 把光标放到目标格。 */
function commitThen(ctx: TableCtx, target: TablePoint, offset: number): void {
  const grid = readGrid(ctx.table, ctx.grid);
  ctx.grid = grid;
  ctx.selection = single(target);
  rememberFocus(grid, target, offset);
  commit(ctx);
}

function enter(ctx: TableCtx, point: TablePoint): void {
  const target = step(ctx.grid, point, "down");
  if (target) {
    commitThen(ctx, target, 0);
    return;
  }
  ctx.selection = single({ row: ctx.grid.rows.length - 1, col: point.col });
  applyCommand(ctx, "rowBelow");
}

/** Shift + 左右键在文本边界上扩选整格；光标还在字中间时交给浏览器的文本选择。 */
function extendByKey(ctx: TableCtx, cell: HTMLElement, dir: Direction): boolean {
  const offset = caretOffset(cell);
  const length = textOf(cell).length;
  const edge = (dir === "left" && offset === 0) || (dir === "right" && offset === length);
  if (!edge) return false;

  const moved = moveSelection(ctx.grid, ctx.selection, dir, true);
  if (moved === ctx.selection) return false;
  ctx.selection = moved;
  paint(ctx);
  return true;
}

function focusCell(ctx: TableCtx, point: TablePoint, offset = 0): void {
  const cell = cellAt(ctx.table, anchorOf(ctx.grid, point));
  if (cell) setCaret(cell, offset);
}

/** 范围选择态下直接输入：清空选区内所有格子，把光标放到活动格开头，
 *  随后交给浏览器把这次按键写进去。 */
function clearForTyping(ctx: TableCtx, rect: TableRect): void {
  const anchor = anchorOf(ctx.grid, ctx.selection.anchor);
  const next = cloneGrid(ctx.grid);
  for (const cell of cellsOf(ctx.table)) {
    const at = pointOf(cell);
    if (at.row < rect.r1 || at.row > rect.r2 || at.col < rect.c1 || at.col > rect.c2) continue;
    cell.textContent = "";
    if (next.rows[at.row] && next.spans[at.row]?.[at.col]) next.rows[at.row][at.col] = "";
  }
  ctx.grid = next;
  ctx.selection = single(anchor);
  paint(ctx);
  focusCell(ctx, anchor, 0);
}

function moveInGrid(ctx: TableCtx, dir: Direction, extend: boolean): void {
  const base: TableSelection = extend
    ? ctx.selection
    : single(anchorOf(ctx.grid, ctx.selection.anchor));
  const next = moveSelection(ctx.grid, base, dir, extend);
  if (next === ctx.selection) return;
  ctx.selection = next;
  paint(ctx);
  if (!extend) focusCell(ctx, next.focus, 0);
}

function onArrow(
  ctx: TableCtx,
  event: KeyboardEvent,
  dir: Direction,
  cell: HTMLElement,
  point: TablePoint,
): void {
  if (hasRange(ctx)) {
    event.preventDefault();
    moveInGrid(ctx, dir, event.shiftKey);
    return;
  }
  if (dir === "up" || dir === "down") {
    event.preventDefault();
    if (event.shiftKey) {
      const moved = moveSelection(ctx.grid, ctx.selection, dir, true);
      ctx.selection = moved;
      paint(ctx);
      return;
    }
    const target = step(ctx.grid, point, dir);
    if (target) commitThen(ctx, target, 0);
    return;
  }
  if (event.shiftKey && extendByKey(ctx, cell, dir)) event.preventDefault();
}

function specialKey(
  ctx: TableCtx,
  event: KeyboardEvent,
  cell: HTMLElement,
  point: TablePoint,
): boolean {
  if (event.key === "Tab") {
    event.preventDefault();
    tab(ctx, point, !event.shiftKey);
    return true;
  }
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    enter(ctx, hasRange(ctx) ? anchorOf(ctx.grid, ctx.selection.anchor) : point);
    return true;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    commit(ctx);
    cell.blur();
    return true;
  }
  if ((event.key === "Delete" || event.key === "Backspace") && hasRange(ctx)) {
    event.preventDefault();
    applyCommand(ctx, "clear");
    return true;
  }
  return false;
}

function isPrintable(event: KeyboardEvent): boolean {
  return event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
}

function onKey(ctx: TableCtx, event: KeyboardEvent): void {
  // 组合态的回车/方向键属于输入法（候选上屏、翻页），表格不抢
  if (isImeKey(event)) return;
  const cell = cellFrom(event.target);
  if (!cell) return;
  const point = pointOf(cell);
  if (specialKey(ctx, event, cell, point)) return;
  if (onModifierKey(ctx, event)) return;
  const dir = ARROWS[event.key];
  if (dir) {
    onArrow(ctx, event, dir, cell, point);
    return;
  }
  if (hasRange(ctx) && isPrintable(event)) {
    clearForTyping(ctx, rectOfSelection(ctx.grid, ctx.selection));
  }
}

/** 修饰键：保存 / 撤销 / 重做 / 填充。返回 true 表示这次按键已经被吃掉。 */
function onModifierKey(ctx: TableCtx, event: KeyboardEvent): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return false;
  const key = event.key.toLowerCase();

  if (key === "s") {
    commit(ctx);
    return false;
  }
  if (key === "d" || key === "r") {
    event.preventDefault();
    event.stopPropagation();
    applyCommand(ctx, key === "d" ? "fillDown" : "fillRight");
    return true;
  }
  if (key !== "z" && key !== "y") return false;

  event.preventDefault();
  event.stopPropagation();
  commit(ctx);
  if (key === "z" && !event.shiftKey) undo(ctx.view);
  else redo(ctx.view);
  ctx.view.focus();
  return true;
}

export function attachKeys(ctx: TableCtx): void {
  ctx.wrap.addEventListener("keydown", (event) => onKey(ctx, event));
}

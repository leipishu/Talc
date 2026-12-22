/** 一次表格编辑的会话：上下文、提交、命令执行、选择绘制。
 *
 *  widget 会重建（结构改动、源码里出现 `|`），所以"当前是哪张表"只能靠
 *  区间与网格指纹认领：`commit()` 记住写回后的长度，`rememberFocus()` 把光标
 *  目标交给重建后的新 widget。 */

import type { EditorView } from "@codemirror/view";
import { gridSignature } from "./grid";
import { htmlTable } from "./html";
import { serializeGfm } from "./gfm";
import { readGrid } from "./cells";
import { runCommand } from "./commands";
import type { TableLinkOptions } from "./inline";
import type { TableCommand } from "./commands";
import { isSelected, rectOfSelection, single } from "./selection";
import type { TableSelection } from "./selection";
import type { TableGrid, TablePoint } from "./grid";

export interface TableCtx {
  view: EditorView;
  wrap: HTMLElement;
  table: HTMLTableElement;
  grid: TableGrid;
  syntax: "gfm" | "html";
  /** 链接的视图口径与双链解析：与正文链接共用一套判定 */
  links: TableLinkOptions;
  selection: TableSelection;
  from: number;
  to: number;
  /** 已经写回、DOM 即将被替换：旧回调不能再动文档 */
  dead: boolean;
}

interface FocusMemo {
  key: string;
  row: number;
  col: number;
  offset: number;
}

let memo: FocusMemo | null = null;

export function rememberFocus(grid: TableGrid, point: TablePoint, offset: number): void {
  memo = { key: gridSignature(grid), row: point.row, col: point.col, offset };
}

/** 新 widget 认领光标。指纹对不上就说明是另一张表，不抢焦点。 */
export function takeFocus(grid: TableGrid): FocusMemo | null {
  if (!memo || memo.key !== gridSignature(grid)) return null;
  const found = memo;
  memo = null;
  return found;
}

/** 网格 → 源码。GFM 写不出跨度或没有表头时自动改用 HTML。 */
export function sourceOf(
  grid: TableGrid,
  syntax: "gfm" | "html",
): { text: string; syntax: "gfm" | "html" } {
  if (syntax === "gfm") {
    const markdown = serializeGfm(grid);
    if (markdown !== null) return { text: markdown, syntax: "gfm" };
  }
  return { text: htmlTable(grid), syntax: "html" };
}

/** 让编辑器光标停在表格块首。
 *
 *  单元格是原子块，光标本来进不去；但用户点表格时编辑器选区若还留在别处
 *  （常见是文档开头），撤销这一步会把它恢复并滚进视野——整页就跳回顶部。
 *  只改选区、不改文档，块级装饰不会重建。 */
export function syncEditorSelection(ctx: TableCtx): void {
  if (ctx.view.state.selection.main.head === ctx.from) return;
  ctx.view.dispatch({ selection: { anchor: ctx.from } });
}

/** 这张表能不能改回 Markdown 语法：没有合并、且首行是表头。 */
export function canUseMarkdown(grid: TableGrid): boolean {
  return serializeGfm(grid) !== null;
}

/** 手动切换语法。GFM → HTML 随时可以；HTML → GFM 只在这张表没有合并时成立。
 *
 *  自动切换只发生在"合并 / 拆表头"这类 GFM 表达不了的操作上（见 `sourceOf`）；
 *  反向不自动做——用户手写的 `<table>` 不该被悄悄改写成 `| a | b |`。 */
export function convertSyntax(ctx: TableCtx, target: "gfm" | "html"): boolean {
  const grid = readGrid(ctx.table, ctx.grid);
  const text = target === "gfm" ? serializeGfm(grid) : htmlTable(grid);
  if (text === null) return false;

  const before = ctx.view.state.sliceDoc(ctx.from, ctx.to);
  ctx.grid = grid;
  ctx.syntax = target;
  if (text === before) return true;

  rememberFocus(grid, ctx.selection.focus, 0);
  ctx.view.dispatch({ changes: { from: ctx.from, to: ctx.to, insert: text } });
  ctx.to = ctx.from + text.length;
  ctx.dead = true;
  return true;
}

/** 把 DOM 里的文字收进网格并写回文档。返回落盘后的网格。
 *
 *  写回即意味着 widget 会重建（源码里必然有 `|` 或换行），所以这里置 `dead`，
 *  后续的提交都交给新实例。 */
export function commit(ctx: TableCtx): TableGrid {
  const grid = readGrid(ctx.table, ctx.grid);
  if (ctx.dead) return grid;

  const source = sourceOf(grid, ctx.syntax);
  const before = ctx.view.state.sliceDoc(ctx.from, ctx.to);
  ctx.grid = grid;
  ctx.syntax = source.syntax;
  if (source.text === before) return grid;

  ctx.view.dispatch({ changes: { from: ctx.from, to: ctx.to, insert: source.text } });
  ctx.to = ctx.from + source.text.length;
  ctx.dead = true;
  return grid;
}

/** 执行结构命令。先把未提交的文字收进来，再改结构，再整块写回。 */
export function applyCommand(ctx: TableCtx, command: TableCommand): boolean {
  const base = readGrid(ctx.table, ctx.grid);
  const result = runCommand(base, ctx.selection, command);
  if (!result) return false;

  const source = sourceOf(result.grid, ctx.syntax);
  const before = ctx.view.state.sliceDoc(ctx.from, ctx.to);
  if (source.text !== before) {
    rememberFocus(result.grid, result.selection.focus, 0);
    ctx.view.dispatch({ changes: { from: ctx.from, to: ctx.to, insert: source.text } });
    ctx.to = ctx.from + source.text.length;
    ctx.dead = true;
    return true;
  }

  // 源码没变（比如对齐循环回到同一个值）：只更新本地状态
  ctx.grid = result.grid;
  ctx.selection = result.selection;
  ctx.syntax = source.syntax;
  paint(ctx);
  return true;
}

/** 直接用一份新网格替换整块源码：剪贴板粘贴、填充这类操作走这里。
 *  与 `applyCommand` 的区别是调用方已经算好了新网格与新选区。 */
export function applyGrid(
  ctx: TableCtx,
  grid: TableGrid,
  selection: TableSelection,
  focus: TablePoint,
): boolean {
  const source = sourceOf(grid, ctx.syntax);
  const before = ctx.view.state.sliceDoc(ctx.from, ctx.to);
  ctx.grid = grid;
  ctx.selection = selection;
  ctx.syntax = source.syntax;
  if (source.text === before) {
    paint(ctx);
    return true;
  }
  rememberFocus(grid, focus, 0);
  ctx.view.dispatch({ changes: { from: ctx.from, to: ctx.to, insert: source.text } });
  ctx.to = ctx.from + source.text.length;
  ctx.dead = true;
  return true;
}

/** 选择态：单格不画底色（光标已经说明了），多格按锚点整格高亮。 */
export function paint(ctx: TableCtx): void {
  const rect = rectOfSelection(ctx.grid, ctx.selection);
  const single = ctx.selection.kind === "cells" && rect.r1 === rect.r2 && rect.c1 === rect.c2;
  for (const cell of ctx.table.querySelectorAll<HTMLElement>("th,td")) {
    const point = { row: Number(cell.dataset.row ?? 0), col: Number(cell.dataset.col ?? 0) };
    cell.classList.toggle("is-sel", !single && isSelected(ctx.grid, rect, point));
  }
  ctx.wrap.dataset.selected = single ? "cell" : ctx.selection.kind;
}

export function selectPoint(ctx: TableCtx, point: TablePoint): void {
  ctx.selection = single(point);
  paint(ctx);
}

export function extendTo(ctx: TableCtx, point: TablePoint): void {
  ctx.selection = { ...ctx.selection, focus: point, kind: "cells" };
  paint(ctx);
}

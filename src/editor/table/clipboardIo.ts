/** 表格剪贴板：范围复制 / 剪切 / 粘贴（TSV + HTML 表格）。
 *
 *  单元格里是 Markdown 行内格式，复制时同时给纯文本 TSV 与渲染过的 HTML 表格；
 *  粘贴时优先读 HTML 表格（保留粗体等格式），否则按 TSV 铺开，越界自动扩表。
 *  单格内没有选区时仍交给浏览器原生复制粘贴，不打断格内编辑。 */

import { renderInline, serializeInline } from "./inline";
import { matrixOf, parseTsv, pasteMatrix, tsvOf } from "./clipboard";
import { readGrid } from "./cells";
import { applyCommand, applyGrid } from "./session";
import { rectOfSelection, single } from "./selection";
import type { TableCtx } from "./session";
import type { TableRect } from "./grid";

function selectedRect(ctx: TableCtx): TableRect {
  return rectOfSelection(ctx.grid, ctx.selection);
}

function hasRange(ctx: TableCtx): boolean {
  const rect = selectedRect(ctx);
  const one = ctx.selection.kind === "cells" && rect.r1 === rect.r2 && rect.c1 === rect.c2;
  return !one;
}

function htmlTableOf(ctx: TableCtx, rect: TableRect): string {
  const table = document.createElement("table");
  const body = document.createElement("tbody");
  for (let row = rect.r1; row <= rect.r2; row += 1) {
    const tr = document.createElement("tr");
    for (let col = rect.c1; col <= rect.c2; col += 1) {
      const cell = document.createElement("td");
      const text = ctx.grid.spans[row]?.[col] ? (ctx.grid.rows[row]?.[col] ?? "") : "";
      if (text) renderInline(cell, text, ctx.links);
      tr.append(cell);
    }
    body.append(tr);
  }
  table.append(body);
  return table.outerHTML;
}

/** 从剪贴板 HTML 里抽第一张表；没有表就返回 null，交给 TSV 或原生粘贴。 */
function matrixFromHtml(html: string): string[][] | null {
  if (!/<table[\s>]/i.test(html)) return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const table = doc.querySelector("table");
  if (!table) return null;
  const rows = [...table.querySelectorAll("tr")];
  const matrix: string[][] = [];
  for (const tr of rows) {
    const cells: string[] = [];
    for (const cell of tr.querySelectorAll("th,td")) {
      const text = serializeInline(cell);
      const span = cell instanceof HTMLTableCellElement ? Math.max(1, cell.colSpan) : 1;
      cells.push(text);
      for (let extra = 1; extra < span; extra += 1) cells.push("");
    }
    if (cells.length > 0) matrix.push(cells);
  }
  return matrix.length > 0 ? matrix : null;
}

function onCopy(ctx: TableCtx, event: ClipboardEvent, cut: boolean): void {
  if (!hasRange(ctx)) return;
  const grid = readGrid(ctx.table, ctx.grid);
  ctx.grid = grid;
  const rect = selectedRect(ctx);
  const matrix = matrixOf(grid, rect);
  const data = event.clipboardData;
  if (!data) return;
  event.preventDefault();
  data.setData("text/plain", tsvOf(matrix));
  data.setData("text/html", htmlTableOf(ctx, rect));
  if (cut) applyCommand(ctx, "clear");
}

function onPaste(ctx: TableCtx, event: ClipboardEvent): void {
  const data = event.clipboardData;
  if (!data) return;
  const html = data.getData("text/html");
  const text = data.getData("text/plain");
  let matrix = matrixFromHtml(html);
  if (!matrix) {
    if (!/[\t\n]/.test(text)) return;
    matrix = parseTsv(text);
  }
  event.preventDefault();
  const grid = readGrid(ctx.table, ctx.grid);
  ctx.grid = grid;
  const rect = selectedRect(ctx);
  const start = { row: rect.r1, col: rect.c1 };
  const result = pasteMatrix(grid, start, matrix);
  applyGrid(ctx, result.grid, single(start), start);
}

export function attachClipboard(ctx: TableCtx): void {
  ctx.wrap.addEventListener("copy", (event) => onCopy(ctx, event, false));
  ctx.wrap.addEventListener("cut", (event) => onCopy(ctx, event, true));
  ctx.wrap.addEventListener("paste", (event) => onPaste(ctx, event));
}

/** 单元格 DOM：建表、读回文字、光标定位。
 *
 *  `contenteditable` 的坑都在这一层：`innerText` 会带换行与不换行空格，
 *  光标位置要用文本节点偏移量表达（`Range` 的 offset 是节点内的，不是整格的）。 */

import { cloneGrid, widthOf } from "./grid";
import { renderInline, serializeInline } from "./inline";
import type { TableLinkOptions } from "./inline";
import type { TableGrid, TablePoint } from "./grid";

/** 建一张能编辑的表：合并信息写成 rowspan / colspan，锚点格带坐标。 */
export function buildTable(grid: TableGrid, links: TableLinkOptions): HTMLTableElement {
  const table = document.createElement("table");
  const start = grid.header ? 1 : 0;

  if (grid.header) {
    const head = document.createElement("thead");
    head.append(buildRow(grid, 0, "th", links));
    table.append(head);
  }
  const body = document.createElement("tbody");
  for (let row = start; row < grid.rows.length; row++) {
    body.append(buildRow(grid, row, "td", links));
  }
  table.append(body);
  return table;
}

function buildRow(
  grid: TableGrid,
  row: number,
  tag: "th" | "td",
  links: TableLinkOptions,
): HTMLTableRowElement {
  const tr = document.createElement("tr");
  for (let col = 0; col < widthOf(grid); col++) {
    const span = grid.spans[row]?.[col];
    if (!span) continue;

    const cell = document.createElement(tag);
    // 要允许 `<strong>` / `<code>` 这些行内元素，所以不是 plaintext-only；
    // 粘贴与回车由 input.ts 自己接管，用户敲不出乱七八糟的标签。
    cell.contentEditable = "true";
    cell.spellcheck = false;
    cell.dataset.row = String(row);
    cell.dataset.col = String(col);
    renderInline(cell, grid.rows[row]?.[col] ?? "", links);
    if (span.rowspan > 1) cell.rowSpan = span.rowspan;
    if (span.colspan > 1) cell.colSpan = span.colspan;
    const align = grid.align[col];
    if (align) cell.style.textAlign = align;
    tr.append(cell);
  }
  return tr;
}

/** 事件目标所在的单元格（点在行内 `<strong>` 上时向上找）。 */
export function cellFrom(target: EventTarget | null): HTMLTableCellElement | null {
  return target instanceof Element
    ? (target.closest("td,th") as HTMLTableCellElement | null)
    : null;
}

export function cellsOf(table: HTMLElement): HTMLTableCellElement[] {
  return [...table.querySelectorAll<HTMLTableCellElement>("th,td")];
}

export function pointOf(cell: HTMLElement): TablePoint {
  return { row: Number(cell.dataset.row ?? 0), col: Number(cell.dataset.col ?? 0) };
}

/** 找到坐标对应的单元格。被覆盖的槽位没有自己的 DOM，由调用方先归位。 */
export function cellAt(table: HTMLElement, point: TablePoint): HTMLTableCellElement | null {
  return (
    cellsOf(table).find((cell) => {
      const at = pointOf(cell);
      return at.row === point.row && at.col === point.col;
    }) ?? null
  );
}

/** 单元格的可见文字（不含标记）。光标偏移、边界判断都用它；
 *  写回文档用 `serializeInline`，那个会带上 `**` 之类的标记。 */
export function textOf(cell: HTMLElement): string {
  return (cell.innerText ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s*\n+\s*/g, " ")
    .trim();
}

/** 从 DOM 读回文字。跨度不变（结构操作走模型），只更新锚点格的文本。 */
export function readGrid(table: HTMLElement, grid: TableGrid): TableGrid {
  const next = cloneGrid(grid);
  for (const cell of cellsOf(table)) {
    const { row, col } = pointOf(cell);
    if (!next.rows[row] || next.spans[row]?.[col] === null) continue;
    next.rows[row][col] = serializeInline(cell);
  }
  return next;
}

/** 光标在单元格文本里的字符偏移。 */
export function caretOffset(cell: HTMLElement): number {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return 0;
  const range = selection.getRangeAt(0);
  if (!cell.contains(range.endContainer)) return textOf(cell).length;
  const measure = document.createRange();
  measure.selectNodeContents(cell);
  measure.setEnd(range.endContainer, range.endOffset);
  return measure.toString().length;
}

function locate(cell: HTMLElement, offset: number): { node: Text; offset: number } | null {
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (remaining <= text.length) return { node: text, offset: remaining };
    remaining -= text.length;
  }
  return null;
}

/** 把光标放到单元格的第 `offset` 个字符后面。合并 / 插行之后靠它把光标接回来。
 *
 *  `preventScroll`：widget 是重建出来的，focus() 默认会把格子滚进视野，
 *  用户在表格底部合并一次，整页就被拽上去半屏。 */
export function setCaret(cell: HTMLElement, offset: number): void {
  cell.focus({ preventScroll: true });
  const range = document.createRange();
  const spot = locate(cell, offset);
  if (spot) range.setStart(spot.node, spot.offset);
  else range.selectNodeContents(cell);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

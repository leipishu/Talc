/** 表格的鼠标 / 键盘 / 粘贴事件。
 *
 *  三条规则：
 *  1. 单击选格并落光标；拖动跨格才是"选一片"，不是选文字。
 *  2. `Tab` / `Enter` 在网格里走，按锚点跳过被合并掉的槽位。
 *  3. 离开表格（或按修饰键做保存这类全局动作）之前，先把文字写回文档。 */

import { redo, undo } from "@codemirror/commands";
import { anchorOf } from "./grid";
import {
  applyCommand,
  commit,
  extendTo,
  paint,
  rememberFocus,
  selectPoint,
  syncEditorSelection,
  takeFocus,
} from "./session";
import type { TableCtx } from "./session";
import { caretOffset, pointOf, readGrid, setCaret, textOf } from "./cells";
import { openLinkPopover } from "../linkEdit";
import { openExternal } from "../../ipc";
import { colSelection, moveSelection, rowSelection, single, step, tabTarget } from "./selection";
import type { Direction } from "./selection";
import type { TablePoint } from "./grid";

const ARROWS: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

/** 指针落在哪一个**槽位**。
 *
 *  合并格里没有子元素，`pointOf(cell)` 只会给出锚点：拖到跨列格的右半边，
 *  选区会停在左边那列。这里按指针在格子里的相对位置把偏移算回来，
 *  选区才能一直延伸到指针真正所在的那一列/行。 */
function pointUnder(ctx: TableCtx, cell: HTMLTableCellElement, event: MouseEvent): TablePoint {
  const at = pointOf(cell);
  const span = ctx.grid.spans[at.row]?.[at.col];
  if (!span || (span.rowspan === 1 && span.colspan === 1)) return at;

  const box = cell.getBoundingClientRect();
  const ratio = (value: number, start: number, size: number) =>
    size > 0 ? Math.max(0, Math.min(1, (value - start) / size)) : 0;
  const col = Math.min(
    span.colspan - 1,
    Math.floor(ratio(event.clientX, box.left, box.width) * span.colspan),
  );
  const row = Math.min(
    span.rowspan - 1,
    Math.floor(ratio(event.clientY, box.top, box.height) * span.rowspan),
  );
  return { row: at.row + row, col: at.col + col };
}

function cellFrom(target: EventTarget | null): HTMLTableCellElement | null {
  return target instanceof Element
    ? (target.closest("td,th") as HTMLTableCellElement | null)
    : null;
}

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

/** 先把当前格写回，再让重建后的 widget 把光标放到目标格。
 *  指纹用"写回之后的网格"算，新实例才认领得到。 */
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

function onKey(ctx: TableCtx, event: KeyboardEvent): void {
  const cell = cellFrom(event.target);
  if (!cell) return;
  const point = pointOf(cell);

  if (event.key === "Tab") {
    event.preventDefault();
    tab(ctx, point, !event.shiftKey);
    return;
  }
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    enter(ctx, point);
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    commit(ctx);
    cell.blur();
    return;
  }
  if ((event.key === "Delete" || event.key === "Backspace") && hasRange(ctx)) {
    event.preventDefault();
    applyCommand(ctx, "clear");
    return;
  }
  if (onModifierKey(ctx, event)) return;
  const dir = ARROWS[event.key];
  if (dir && event.shiftKey && extendByKey(ctx, cell, dir)) event.preventDefault();
}

/** 修饰键：保存 / 撤销 / 重做。返回 true 表示这次按键已经被吃掉。
 *
 *  撤销重做交给编辑器历史：焦点在单元格或工具条上时，浏览器会把 Ctrl+Z 当成
 *  contenteditable 的原生撤销（只回退一格文字，表格结构不动），CodeMirror 的
 *  键位绑定又收不到事件——两边都不做，表现就是"有时能撤、有时不能"。
 *  这里先落盘，再走文档级撤销。保存则继续冒泡，交给全局那套。 */
function onModifierKey(ctx: TableCtx, event: KeyboardEvent): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return false;
  const key = event.key.toLowerCase();

  if (key === "s") {
    commit(ctx);
    return false;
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

/** 表格里的链接：点文字改地址，Ctrl/Cmd+点击交给系统浏览器。 */
function openLink(ctx: TableCtx, link: HTMLAnchorElement): void {
  const cell = link.closest("td,th");
  if (!(cell instanceof HTMLElement)) return;
  const rect = link.getBoundingClientRect();
  openLinkPopover({
    target: link.getAttribute("href") ?? "",
    anchor: { left: rect.left, bottom: rect.bottom },
    label: "链接地址",
    placeholder: "https://",
    onCommit: (next) => {
      if (!ctx.wrap.contains(link) || ctx.dead) return;
      if (next) link.setAttribute("href", next);
      else link.replaceWith(...link.childNodes);
      const grid = readGrid(ctx.table, ctx.grid);
      ctx.grid = grid;
      const point = pointOf(cell);
      rememberFocus(grid, point, caretOffset(cell));
      commit(ctx);
    },
    onClose: (refocus) => {
      if (refocus && ctx.wrap.contains(cell)) cell.focus();
    },
    scrollTarget: ctx.view.scrollDOM,
  });
}

function onPointerDown(
  ctx: TableCtx,
  event: MouseEvent,
  drag: { anchor: TablePoint | null },
): void {
  if (event.button !== 0) return;
  const cell = cellFrom(event.target);
  if (!cell) return;
  syncEditorSelection(ctx);
  const point = pointUnder(ctx, cell, event);

  if (event.altKey) {
    event.preventDefault();
    ctx.selection = event.shiftKey
      ? colSelection(ctx.grid, point.col)
      : rowSelection(ctx.grid, point.row);
    paint(ctx);
    return;
  }
  if (event.shiftKey) {
    event.preventDefault();
    extendTo(ctx, point);
    return;
  }

  selectPoint(ctx, point);
  drag.anchor = point;
  document.addEventListener("mouseup", () => (drag.anchor = null), { once: true });
}

function onPointerMove(
  ctx: TableCtx,
  event: MouseEvent,
  drag: { anchor: TablePoint | null },
): void {
  if (!drag.anchor) return;
  const cell = cellFrom(event.target);
  if (!cell) return;
  const point = pointUnder(ctx, cell, event);
  if (point.row === ctx.selection.focus.row && point.col === ctx.selection.focus.col) return;

  event.preventDefault();
  window.getSelection()?.removeAllRanges();
  ctx.selection = { anchor: drag.anchor, focus: point, kind: "cells" };
  paint(ctx);
}

export function attachInput(ctx: TableCtx): void {
  const drag: { anchor: TablePoint | null } = { anchor: null };

  // 表格自己处理事件，别让编辑器把光标塞进被替换的区间
  ctx.wrap.addEventListener("mousedown", (event) => {
    event.stopPropagation();
    onPointerDown(ctx, event, drag);
  });
  ctx.wrap.addEventListener("mousemove", (event) => onPointerMove(ctx, event, drag));
  ctx.wrap.addEventListener("keydown", (event) => onKey(ctx, event));
  ctx.wrap.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest("a[href]");
    if (!(link instanceof HTMLAnchorElement) || !ctx.wrap.contains(link)) return;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      void openExternal(link.getAttribute("href") ?? "").catch(() => undefined);
      return;
    }
    const selection = window.getSelection();
    // 拖选链接文字时不要弹输入框，先让用户把选区拉出来
    if (
      selection &&
      !selection.isCollapsed &&
      selection.anchorNode &&
      link.contains(selection.anchorNode)
    ) {
      return;
    }
    event.preventDefault();
    openLink(ctx, link);
  });

  // 粘贴只取纯文本：网页里的表格样式带进来会污染源码
  ctx.wrap.addEventListener("paste", (event) => {
    const text = event.clipboardData?.getData("text/plain");
    if (text === undefined) return;
    event.preventDefault();
    document.execCommand("insertText", false, text.replace(/\r?\n/g, " "));
  });

  ctx.wrap.addEventListener("focusout", (event) => {
    if (ctx.dead) return;
    const next = event.relatedTarget as Node | null;
    if (next && ctx.wrap.contains(next)) return;
    // 焦点进了链接编辑浮层：表格 DOM 先留着，提交由浮层的 onCommit 负责
    if (next instanceof Element && next.closest(".linkpop")) return;
    commit(ctx);
  });

  // 选中整行 / 整列后，点一下别处就回到单格
  ctx.wrap.addEventListener("focusin", () => {
    if (ctx.selection.kind !== "cells") {
      ctx.selection = single(anchorOf(ctx.grid, ctx.selection.focus));
      paint(ctx);
    }
  });
}

/** 重建之后把光标接回来。落点由 `rememberFocus` 记录，指纹对不上就不抢焦点。 */
export function restoreCaret(ctx: TableCtx): void {
  const found = takeFocus(ctx.grid);
  if (!found) return;
  const cell = ctx.table.querySelector<HTMLElement>(
    `[data-row="${found.row}"][data-col="${found.col}"]`,
  );
  if (!cell) return;
  requestAnimationFrame(() => setCaret(cell, found.offset));
}

/** 表格的鼠标与焦点事件；键盘在 `keys.ts`，剪贴板在 `clipboardIo.ts`。
 *
 *  三条规则：
 *  1. 单击选格并落光标；拖动跨格才是"选一片"，不是选文字。
 *  2. `Tab` / `Enter` 在网格里走，按锚点跳过被合并掉的槽位。
 *  3. 离开表格（或按修饰键做保存这类全局动作）之前，先把文字写回文档。 */

import { anchorOf } from "./grid";
import { commit, extendTo, paint, selectPoint, syncEditorSelection, takeFocus } from "./session";
import type { TableCtx } from "./session";
import { cellFrom, pointOf, setCaret } from "./cells";
import { attachKeys } from "./keys";
import { attachClipboard } from "./clipboardIo";
import { attachLinks } from "./links";
import { colSelection, rowSelection, single } from "./selection";
import type { TablePoint } from "./grid";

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
  attachKeys(ctx);
  attachClipboard(ctx);
  attachLinks(ctx);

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

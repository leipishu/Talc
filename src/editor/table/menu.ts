/** 表格的右键菜单。
 *
 *  工具条已经有一遍按钮了，右键菜单不是重复，而是"手已经在格子上"时的捷径：
 *  右击先选中被点的那一格，再给动作。文案与工具条共用同一套 i18n 键。 */

import { t } from "../../i18n";
import { openCustomMenu } from "../../ui/shell/menu";
import { copyText } from "../../ui/shell/menuParts";
import { htmlTable } from "./html";
import { serializeGfm } from "./gfm";
import { applyCommand, canUseMarkdown, convertSyntax, paint, syncEditorSelection } from "./session";
import type { TableCtx } from "./session";
import { tableActiveFormats } from "./domFormat";
import { anchorOf } from "./grid";
import { isSelected, rectOfSelection } from "./selection";
import { pointOf, readGrid } from "./cells";
import { runFormat } from "../format";
import type { TableCommand } from "./commands";

function command(ctx: TableCtx, name: TableCommand, label: string) {
  return { label, run: () => applyCommand(ctx, name) };
}

/** 右击落在选区里就保持选区不动——拖选一片再右键，菜单该作用于这一片；
 *  落在选区外才把这一格选上。 */
function pickCell(ctx: TableCtx, target: EventTarget | null): void {
  if (!(target instanceof Element)) return;
  const cell = target.closest("td,th");
  if (!cell) return;

  const point = pointOf(cell as HTMLElement);
  if (isSelected(ctx.grid, rectOfSelection(ctx.grid, ctx.selection), point)) return;

  const anchor = anchorOf(ctx.grid, point);
  ctx.selection = { anchor, focus: anchor, kind: "cells" };
  paint(ctx);
}

export function attachMenu(ctx: TableCtx): void {
  ctx.wrap.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    syncEditorSelection(ctx);
    pickCell(ctx, event.target);

    // 不在这里提交：提交会重建 widget，菜单里的动作就指向了旧的 DOM
    const grid = readGrid(ctx.table, ctx.grid);
    const markdown = serializeGfm(grid);
    // 只在真的选中了一段文字时才给行内格式，否则菜单里全是点了没反应的项目
    const selection = window.getSelection();
    const picked =
      selection !== null && !selection.isCollapsed && ctx.wrap.contains(selection.anchorNode);
    const active = tableActiveFormats(ctx.view) ?? new Set<string>();
    const inline = picked
      ? [
          { label: t("fmt.bold"), on: active.has("bold"), run: () => runFormat(ctx.view, "bold") },
          {
            label: t("fmt.italic"),
            on: active.has("italic"),
            run: () => runFormat(ctx.view, "italic"),
          },
          { label: t("fmt.code"), on: active.has("code"), run: () => runFormat(ctx.view, "code") },
          {
            label: t("fmt.strike"),
            on: active.has("strike"),
            run: () => runFormat(ctx.view, "strike"),
          },
        ]
      : [];
    openCustomMenu({
      x: event.clientX,
      y: event.clientY,
      title: t("editor.table.menuTitle"),
      items: [
        ...inline,
        command(ctx, "merge", t("editor.table.merge")),
        command(ctx, "split", t("editor.table.split")),
        command(ctx, "rowAbove", t("editor.table.rowAboveHint")),
        command(ctx, "rowBelow", t("editor.table.rowBelowHint")),
        command(ctx, "deleteRow", t("editor.table.deleteRowHint")),
        command(ctx, "colLeft", t("editor.table.colLeftHint")),
        command(ctx, "colRight", t("editor.table.colRightHint")),
        command(ctx, "deleteCol", t("editor.table.deleteColHint")),
        command(ctx, "align", t("editor.table.align")),
        {
          label: ctx.syntax === "gfm" ? t("editor.table.toHtml") : t("editor.table.toMarkdown"),
          run: () => convertSyntax(ctx, ctx.syntax === "gfm" ? "html" : "gfm"),
        },
        { label: t("editor.table.copyHtml"), run: () => void copyText(htmlTable(grid)) },
        ...(canUseMarkdown(grid) && markdown
          ? [{ label: t("editor.table.copyMarkdown"), run: () => void copyText(markdown) }]
          : []),
      ],
    });
  });
}

/** 表格工具条。按钮全部走 `runCommand`，不在 UI 里算几何。
 *
 *  合并 / 拆分是这张表的核心操作：GFM 写不出跨度，所以合并时整表会就地
 *  转成 HTML 语法。这件事不再弹确认框——工具条上给一个 `HTML` 徽标说明当前
 *  语法，用户随时可以点「源码」看标签。 */

import { t } from "../../i18n";
import { requestTableExport } from "../tableExport";
import { tableDataOf } from "./gfm";
import { applyCommand, canUseMarkdown, commit, convertSyntax } from "./session";
import type { TableCtx } from "./session";
import type { TableCommand } from "./commands";
import { revealHtml } from "../htmlReveal";

interface Item {
  label: string;
  hint: string;
  run: () => void;
}

function button(item: Item): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = item.label;
  element.title = item.hint;
  // 别让按钮抢走单元格焦点：失焦会先触发一次写回，结构操作就晚了一步
  element.addEventListener("mousedown", (event) => event.preventDefault());
  element.addEventListener("click", item.run);
  return element;
}

function commandItem(ctx: TableCtx, command: TableCommand, label: string, hint: string): Item {
  return { label, hint, run: () => applyCommand(ctx, command) };
}

export function buildBar(ctx: TableCtx): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "cm-table__bar";

  const items: Item[] = [
    commandItem(ctx, "merge", t("editor.table.merge"), t("editor.table.mergeHint")),
    commandItem(ctx, "split", t("editor.table.split"), t("editor.table.splitHint")),
    commandItem(ctx, "rowAbove", t("editor.table.rowAbove"), t("editor.table.rowAboveHint")),
    commandItem(ctx, "rowBelow", t("editor.table.rowBelow"), t("editor.table.rowBelowHint")),
    commandItem(ctx, "deleteRow", t("editor.table.deleteRow"), t("editor.table.deleteRowHint")),
    commandItem(ctx, "colLeft", t("editor.table.colLeft"), t("editor.table.colLeftHint")),
    commandItem(ctx, "colRight", t("editor.table.colRight"), t("editor.table.colRightHint")),
    commandItem(ctx, "deleteCol", t("editor.table.deleteCol"), t("editor.table.deleteColHint")),
    commandItem(ctx, "align", t("editor.table.align"), t("editor.table.alignHint")),
    commandItem(ctx, "header", t("editor.table.header"), t("editor.table.headerHint")),
  ];
  items.forEach((item) => bar.append(button(item)));

  const convert = syntaxItem(ctx);
  if (convert) bar.append(convert);
  bar.append(sourceItem(ctx), syntaxBadge(ctx), exportButton(ctx));
  return bar;
}

/** 语法切换：GFM 表可以显式转成 HTML；没有合并的 HTML 表可以转回 Markdown。
 *  合并过的表不给"转 MD"，因为 GFM 根本写不出跨度——按了也只会丢结构。 */
function syntaxItem(ctx: TableCtx): HTMLButtonElement | null {
  if (ctx.syntax === "gfm") {
    return button({
      label: t("editor.table.toHtml"),
      hint: t("editor.table.toHtmlHint"),
      run: () => convertSyntax(ctx, "html"),
    });
  }
  if (!canUseMarkdown(ctx.grid)) return null;
  return button({
    label: t("editor.table.toMarkdown"),
    hint: t("editor.table.toMarkdownHint"),
    run: () => convertSyntax(ctx, "gfm"),
  });
}

/** 露出源码：GFM 表格按行显示 `|`，HTML 表格显示标签。光标移走自动收起。 */
function sourceItem(ctx: TableCtx): HTMLButtonElement {
  const element = button({
    label: t("editor.table.source"),
    hint: t("editor.table.sourceHint"),
    run: () => {
      commit(ctx);
      ctx.view.dispatch({ effects: revealHtml.of({ from: ctx.from, to: ctx.to }) });
    },
  });
  return element;
}

/** 当前是 HTML 语法时给个徽标：合并过就回不去 GFM 了，得让用户看得见。 */
function syntaxBadge(ctx: TableCtx): HTMLElement {
  const badge = document.createElement("span");
  badge.dataset.role = "badge";
  badge.textContent = ctx.syntax === "html" ? "HTML" : "MD";
  badge.title = ctx.syntax === "html" ? t("editor.table.htmlHint") : t("editor.table.mdHint");
  return badge;
}

function exportButton(ctx: TableCtx): HTMLButtonElement {
  const dump = document.createElement("button");
  dump.type = "button";
  dump.title = t("editor.table.export");
  dump.setAttribute("aria-label", t("editor.table.export"));
  dump.innerHTML =
    '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" ' +
    'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M8 2.4v7.2M5.2 6.8L8 9.6l2.8-2.8"/>' +
    '<path d="M2.8 11.2v1.4a1 1 0 0 0 1 1h8.4a1 1 0 0 0 1-1v-1.4"/></svg>';
  dump.addEventListener("mousedown", (event) => event.preventDefault());
  dump.addEventListener("click", () => {
    const grid = commit(ctx);
    requestTableExport(ctx.view, tableDataOf(grid));
  });
  return dump;
}

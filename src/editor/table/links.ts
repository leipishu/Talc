/** 表格单元格里的链接交互。
 *
 *  与正文链接同一套口径：直观模式左键改指向，混合模式左键只落光标，
 *  Ctrl/Cmd+左键跳双链或用系统浏览器打开外链，中键保留浏览器打开。
 *  全局链接守卫对表格链接只拦默认导航，不抢这里的处理。 */

import type { TableCtx } from "./session";
import { t } from "../../i18n";
import { commit, rememberFocus } from "./session";
import { caretOffset, pointOf, readGrid } from "./cells";
import { openLinkPopover } from "../linkEdit";
import { openExternal } from "../../ipc";

const EXTERNAL = /^(https?:|mailto:)/i;

/** 双链读 data，普通链接读 href。与正文 `linkAt` 同一口径。 */
function linkTarget(link: HTMLAnchorElement): { kind: "wiki" | "md"; target: string } {
  const wiki = link.dataset.wikiTarget;
  return wiki
    ? { kind: "wiki", target: wiki }
    : { kind: "md", target: link.getAttribute("href") ?? "" };
}

function linkUnder(ctx: TableCtx, target: EventTarget | null): HTMLAnchorElement | null {
  if (!(target instanceof Element)) return null;
  const link = target.closest("a[data-talc-link='table']");
  return link instanceof HTMLAnchorElement && ctx.wrap.contains(link) ? link : null;
}

/** 左键改地址（双链改指向）。浮层只改指向，链接文字本身不动；
 *  只有双链没有别名时文字跟着目标走。 */
function openLink(ctx: TableCtx, link: HTMLAnchorElement): void {
  const cell = link.closest("td,th");
  if (!(cell instanceof HTMLElement)) return;
  const rect = link.getBoundingClientRect();
  const target = linkTarget(link);
  openLinkPopover({
    target: target.target,
    anchor: { left: rect.left, bottom: rect.bottom },
    label: target.kind === "wiki" ? t("editor.link.wikiTarget") : t("editor.link.address"),
    placeholder: target.kind === "wiki" ? t("editor.link.noteName") : "https://",
    onCommit: (next) => {
      if (!ctx.wrap.contains(link) || ctx.dead) return;
      if (!next) {
        link.replaceWith(...link.childNodes);
      } else if (target.kind === "wiki") {
        link.dataset.wikiTarget = next;
        link.setAttribute("href", `#wikilink:${encodeURIComponent(next)}`);
        if (!link.dataset.wikiAlias) link.textContent = next;
      } else {
        link.setAttribute("href", next);
      }
      const grid = readGrid(ctx.table, ctx.grid);
      ctx.grid = grid;
      rememberFocus(grid, pointOf(cell), caretOffset(cell));
      commit(ctx);
    },
    onClose: (refocus) => {
      if (refocus && ctx.wrap.contains(cell)) cell.focus();
    },
    scrollTarget: ctx.view.scrollDOM,
  });
}

function onClick(ctx: TableCtx, event: MouseEvent): void {
  const link = linkUnder(ctx, event.target);
  if (!link) return;
  if (event.ctrlKey || event.metaKey) {
    event.preventDefault();
    event.stopPropagation();
    const { kind, target } = linkTarget(link);
    if (kind === "wiki") ctx.links.wiki?.open(target);
    else if (EXTERNAL.test(target)) void openExternal(target).catch(() => undefined);
    return;
  }
  // 混合模式的正文链接左键只落光标；表格也不能在这里抢出编辑浮层
  if (!ctx.links.editable) return;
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
  event.stopPropagation();
  openLink(ctx, link);
}

function onAuxClick(ctx: TableCtx, event: MouseEvent): void {
  if (event.button !== 1) return;
  const link = linkUnder(ctx, event.target);
  if (!link) return;
  event.preventDefault();
  event.stopPropagation();
  const { kind, target } = linkTarget(link);
  if (kind === "md" && EXTERNAL.test(target)) void openExternal(target).catch(() => undefined);
}

/** 把链接事件挂到这张表上。 */
export function attachLinks(ctx: TableCtx): void {
  ctx.wrap.addEventListener("click", (event) => onClick(ctx, event));
  ctx.wrap.addEventListener("auxclick", (event) => onAuxClick(ctx, event));
}

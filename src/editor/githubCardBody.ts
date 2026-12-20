import type { FeatureFlags } from "../app/features";
import { loadRenderer } from "../preview/renderer";
import { renderLabels } from "../i18n/callouts";

/** 悬停卡里的 issue / PR 正文：按 Markdown 渲染并限制高度，超出的部分在卡片内滚动。
 *  这里只复用 `.pv` 的排版规则（类名已在样式表里），容器本身用内联样式压紧，
 *  不新增 CSS 类，避免把临时 UI 塞进样式棘轮。 */

const NO_FLAGS: FeatureFlags = {
  math: false,
  mermaid: false,
  canvas: false,
  github: false,
  callout: true,
  container: true,
};

function boxStyle(maxHeight: string): string {
  return [
    "overflow-y:auto",
    `max-height:${maxHeight}`,
    "overscroll-behavior:contain",
    "scrollbar-width:thin",
    "padding:0",
    "padding-right:4px",
    "max-width:none",
    "margin:0",
    "font-size:12px",
    "line-height:1.55",
    "color:var(--text-2)",
  ].join(";");
}

function styleRendered(box: HTMLElement): void {
  for (const anchor of box.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    anchor.dataset.linkOpen = "plain";
  }
  for (const image of box.querySelectorAll<HTMLImageElement>("img")) {
    image.style.cssText = "max-width:100%;height:auto;border-radius:var(--r-sm)";
  }
  for (const pre of box.querySelectorAll<HTMLElement>("pre")) {
    pre.style.margin = "8px 0";
  }
  for (const table of box.querySelectorAll<HTMLElement>("table")) {
    table.style.fontSize = "11px";
  }
  const children = box.children;
  const first = children[0];
  const last = children[children.length - 1];
  if (first instanceof HTMLElement) first.style.marginTop = "0";
  if (last instanceof HTMLElement) last.style.marginBottom = "0";
}

export function fillMarkdownBody(
  box: HTMLElement,
  text: string | null,
  fallback: string,
  maxHeight = "240px",
): void {
  box.className = "pv";
  box.style.cssText = boxStyle(maxHeight);
  const trimmed = text?.trim() ?? "";
  if (!trimmed) {
    box.style.color = "var(--text-3)";
    box.textContent = fallback;
    return;
  }
  // 渲染器按需加载：先显示原文，加载完再替换成排版结果
  box.style.whiteSpace = "pre-wrap";
  box.textContent = trimmed;
  void loadRenderer()
    .then((module) => {
      box.innerHTML = module.renderNoteBody(trimmed, NO_FLAGS, undefined, renderLabels());
      box.style.whiteSpace = "normal";
      styleRendered(box);
    })
    .catch(() => undefined);
}

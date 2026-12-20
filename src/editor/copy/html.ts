import type { RenderLabels } from "../../doc/callouts";
import { DEFAULT_CALLOUT_LABELS } from "../../doc/callouts";
import { DEFAULT_CONTAINER_LABELS, type ContainerKind } from "../../doc/containers";
import type { Align, Block, CalloutKind, Inline } from "./model";

export interface RenderOptions {
  labels: RenderLabels;
  /** 把正文里的相对图片地址换成可被剪贴板消费的地址 */
  resolveImage?: (src: string) => string;
}

const CALLOUT_COLORS: Record<CalloutKind, { border: string; bg: string }> = {
  note: { border: "#2f6feb", bg: "#eef4ff" },
  tip: { border: "#2f8f5b", bg: "#edf8f1" },
  important: { border: "#7b52d3", bg: "#f3effc" },
  warning: { border: "#b4751f", bg: "#fdf5e8" },
  caution: { border: "#c0392b", bg: "#fdeeed" },
};

const CONTAINER_COLORS: Record<ContainerKind, { border: string; bg: string; title: string }> = {
  tip: { border: "#2f8f5b", bg: "#edf8f1", title: "#1a7f37" },
  info: { border: "#0969da", bg: "#eef4ff", title: "#0969da" },
  warning: { border: "#b4751f", bg: "#fdf5e8", title: "#9a6700" },
  danger: { border: "#c0392b", bg: "#fdeeed", title: "#cf222e" },
  details: { border: "#8b949e", bg: "#f6f8fa", title: "#57606a" },
};

const HEADING_SIZE: Record<number, string> = {
  1: "20pt",
  2: "16pt",
  3: "14pt",
  4: "12pt",
  5: "11pt",
  6: "11pt",
};

const P_STYLE = "margin:0 0 10pt 0;line-height:1.65;";
const INLINE_CODE =
  "font-family:Consolas,'Courier New',monospace;font-size:10pt;background-color:#f2f3f5;" +
  "color:#c7254e;padding:1px 4px;border-radius:3px;";
const PRE_STYLE =
  "margin:0 0 10pt 0;padding:8pt 10pt;background-color:#f6f8fa;border:1px solid #e1e4e8;" +
  "border-radius:4px;font-family:Consolas,'Courier New',monospace;font-size:10pt;" +
  "line-height:1.5;white-space:pre-wrap;word-wrap:break-word;";

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/"/g, "&quot;");
}

function inlineHtml(nodes: Inline[], opts: RenderOptions): string {
  let out = "";
  for (const node of nodes) {
    if (node.type === "text") out += escapeHtml(node.text.replace(/[ \t]*\r?\n[ \t]*/g, " "));
    else if (node.type === "code")
      out += `<code style="${INLINE_CODE}">${escapeHtml(node.text)}</code>`;
    else if (node.type === "strong") out += `<strong>${inlineHtml(node.children, opts)}</strong>`;
    else if (node.type === "em") out += `<em>${inlineHtml(node.children, opts)}</em>`;
    else if (node.type === "del") out += `<s>${inlineHtml(node.children, opts)}</s>`;
    else if (node.type === "link") {
      const href = escapeAttr(node.href);
      out += `<a href="${href}" style="color:#0969da;text-decoration:underline;">${inlineHtml(node.children, opts)}</a>`;
    } else if (node.type === "image") {
      const src = escapeAttr(opts.resolveImage?.(node.src) ?? node.src);
      out += `<img src="${src}" alt="${escapeAttr(node.alt)}" style="max-width:100%;height:auto;">`;
    } else if (node.type === "html") out += node.html;
    else out += "<br>";
  }
  return out;
}

function headingHtml(block: Block & { type: "heading" }, opts: RenderOptions): string {
  const level = Math.min(6, Math.max(1, block.level));
  const size = HEADING_SIZE[level] ?? "11pt";
  const style = `margin:16pt 0 8pt 0;font-size:${size};font-weight:700;line-height:1.35;color:#1d1d1f;`;
  return `<h${level} style="${style}">${inlineHtml(block.children, opts)}</h${level}>`;
}

function calloutHtml(block: Block & { type: "quote" }, opts: RenderOptions): string {
  const kind = block.callout as CalloutKind;
  const colors = CALLOUT_COLORS[kind];
  const label = escapeHtml(opts.labels[kind] ?? DEFAULT_CALLOUT_LABELS[kind]);
  const body = renderBlocks(block.blocks, opts);
  return (
    `<table style="border-collapse:collapse;width:100%;margin:0 0 10pt 0;"><tr>` +
    `<td style="border-left:3px solid ${colors.border};background-color:${colors.bg};padding:8pt 12pt;">` +
    `<p style="margin:0 0 6pt 0;font-size:10pt;font-weight:700;color:${colors.border};">${label}</p>` +
    `${body}</td></tr></table>`
  );
}

function containerHtml(block: Block & { type: "container" }, opts: RenderOptions): string {
  const colors = CONTAINER_COLORS[block.kind];
  const title = escapeHtml(
    block.title ?? opts.labels[block.kind] ?? DEFAULT_CONTAINER_LABELS[block.kind],
  );
  const body = renderBlocks(block.blocks, opts);
  return (
    `<div style="margin:0 0 10pt 0;padding:8pt 12pt;border:1px solid ${colors.border};` +
    `border-radius:8px;background-color:${colors.bg};color:#222222;">` +
    `<p style="margin:0 0 6pt 0;font-size:10pt;font-weight:700;color:${colors.title};">` +
    `${title}</p>${body}</div>`
  );
}

function listItemHtml(blocks: Block[], opts: RenderOptions): string {
  return blocks
    .map((block, index) => {
      if (block.type !== "para") return renderBlocks([block], opts);
      const inline = inlineHtml(block.children, opts);
      if (!inline) return "";
      return index === 0 ? inline : `<p style="margin:4pt 0 0 0;">${inline}</p>`;
    })
    .join("");
}

function isTaskItem(blocks: Block[]): boolean {
  const first = blocks[0];
  if (!first || first.type !== "para") return false;
  const head = first.children[0];
  return head?.type === "text" && /^[☑☐]/.test(head.text);
}

function listHtml(block: Block & { type: "list" }, opts: RenderOptions): string {
  const tag = block.ordered ? "ol" : "ul";
  const start = block.ordered && block.start !== 1 ? ` start="${block.start}"` : "";
  const items = block.items
    .map((item) => {
      const style = isTaskItem(item)
        ? "list-style-type:none;margin:0 0 4pt 0;"
        : "margin:0 0 4pt 0;";
      return `<li style="${style}">${listItemHtml(item, opts)}</li>`;
    })
    .join("");
  return `<${tag}${start} style="margin:0 0 10pt 0;padding-left:24pt;">${items}</${tag}>`;
}

function cellStyle(align: Align, head: boolean): string {
  const base = "border:1px solid #d0d7de;padding:6px 8px;vertical-align:top;";
  const fill = head ? "background-color:#f6f8fa;font-weight:700;" : "";
  return base + fill + (align ? `text-align:${align};` : "");
}

function rowHtml(cells: Inline[][], align: Align[], head: boolean, opts: RenderOptions): string {
  const tag = head ? "th" : "td";
  const html = cells
    .map((cell, index) => {
      const style = cellStyle(align[index] ?? null, head);
      return `<${tag} style="${style}">${inlineHtml(cell, opts)}</${tag}>`;
    })
    .join("");
  return `<tr>${html}</tr>`;
}

function tableHtml(block: Block & { type: "table" }, opts: RenderOptions): string {
  const head = block.header.length
    ? `<thead>${rowHtml(block.header, block.align, true, opts)}</thead>`
    : "";
  const rows = block.rows.map((row) => rowHtml(row, block.align, false, opts)).join("");
  const body = rows ? `<tbody>${rows}</tbody>` : "";
  return `<table style="border-collapse:collapse;width:100%;margin:0 0 10pt 0;">${head}${body}</table>`;
}

function blockHtml(block: Block, opts: RenderOptions): string {
  switch (block.type) {
    case "para":
      return `<p style="${P_STYLE}">${inlineHtml(block.children, opts)}</p>`;
    case "heading":
      return headingHtml(block, opts);
    case "code":
      return (
        `<pre style="${PRE_STYLE}"><code style="font-family:inherit;font-size:inherit;` +
        `background:none;padding:0;color:inherit;">${escapeHtml(block.text)}</code></pre>`
      );
    case "quote":
      if (block.callout) return calloutHtml(block, opts);
      return (
        `<blockquote style="margin:0 0 10pt 0;padding:4pt 0 4pt 12pt;` +
        `border-left:3px solid #d0d7de;color:#57606a;">${renderBlocks(block.blocks, opts)}</blockquote>`
      );
    case "container":
      return containerHtml(block, opts);
    case "list":
      return listHtml(block, opts);
    case "table":
      return tableHtml(block, opts);
    case "hr":
      return `<hr style="border:0;border-top:1px solid #d0d7de;margin:12pt 0;">`;
    case "html":
      return block.html;
  }
}

function renderBlocks(blocks: Block[], opts: RenderOptions): string {
  return blocks.map((block) => blockHtml(block, opts)).join("");
}

/** 输出一段带内联样式的 HTML 片段：Word 不认外部样式表与 CSS 变量，
 *  所有字号、颜色、边框都必须落在元素自己的 style 上。 */
export function renderHtmlFragment(blocks: Block[], opts: RenderOptions): string {
  return renderBlocks(blocks, opts);
}

/** 剪贴板 HTML 的完整外壳：声明 UTF-8，避免 Word 把中文按系统 ANSI 解码。 */
export function wordDocument(fragment: string): string {
  const body =
    `<div style="font-family:'Segoe UI','Microsoft YaHei',sans-serif;font-size:11pt;` +
    `line-height:1.65;color:#222222;">${fragment}</div>`;
  return (
    `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>` +
    `<!--StartFragment-->${body}<!--EndFragment--></body></html>`
  );
}

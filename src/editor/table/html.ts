/** HTML 表格 ⇄ 网格：`<table>` 的解析与序列化。
 *
 *  几何与合并规则全部在 `table/grid.ts`，这里只管标签这一层：
 *  把 `rowspan/colspan` 读成网格，写回时再摊成属性。
 *
 *  GFM 的 `| a | b |` 表达不了跨行跨列，所以"合并单元格"只能换成 HTML 语法；
 *  `fromTableData` 就是那次转换的起点。 */

import { merge as mergeGrid, split as splitGrid, anchorOf, widthOf } from "./grid";
import type { TableGrid, TableRect } from "./grid";

export type { CellSpan } from "./grid";
export type HtmlTableData = TableGrid;
export type Rect = TableRect;

interface RawCell {
  text: string;
  span: { rowspan: number; colspan: number };
  align: string;
  tag: string;
}

interface Scan {
  rows: RawCell[][];
  current: RawCell[] | null;
  cell: string | null;
  span: { rowspan: number; colspan: number };
  align: string;
  tag: string;
}

/** 把 `<table>` 的源码读成行列 + 合并信息。 */
export function scanHtmlTable(raw: string): HtmlTableData | null {
  const state: Scan = {
    rows: [],
    current: null,
    cell: null,
    span: { rowspan: 1, colspan: 1 },
    align: "",
    tag: "td",
  };

  const tag = /<(\/?)(t[dhr]|thead|tbody|th)((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
  let match = tag.exec(raw);
  let at = 0;
  while (match) {
    const text = raw.slice(at, match.index);
    at = match.index + match[0].length;
    if (state.cell !== null) state.cell += text;
    step(match[1] === "/", match[2].toLowerCase(), match[3], state);
    match = tag.exec(raw);
  }

  if (state.rows.length === 0) return null;
  return layout(state.rows);
}

function step(closing: boolean, name: string, attrs: string, state: Scan): void {
  if (name === "tr") {
    if (!closing) {
      state.current = [];
    } else if (state.current) {
      state.rows.push(state.current);
      state.current = null;
    }
    return;
  }
  if (name !== "th" && name !== "td") return;
  if (!closing) {
    state.cell = "";
    state.span = { rowspan: count(attrs, "rowspan"), colspan: count(attrs, "colspan") };
    state.align = alignOf(attrs);
    state.tag = name;
    return;
  }
  if (state.cell !== null && state.current) {
    state.current.push({
      text: inlineMarkdown(state.cell).trim(),
      span: state.span,
      align: state.align,
      tag: state.tag,
    });
    state.cell = null;
  }
}

/** 单元格对齐：`style="text-align:center"` 读成列对齐。
 *  以前靠"有 colspan 就当居中"猜，合并过的表会被无端居中。 */
function alignOf(attrs: string): string {
  const match = /text-align\s*:\s*(left|center|right)/i.exec(attrs);
  return match ? match[1].toLowerCase() : "";
}

function count(attrs: string, name: string): number {
  const match = new RegExp(`${name}\\s*=\\s*"?([1-9]\\d*)`, "i").exec(attrs);
  return match ? Math.min(Number(match[1]), 20) : 1;
}

/** 把"每行有几个格子"摊平成网格：rowspan / colspan 占住的槽位标成 null。
 *
 *  这一步必须按网格算，不能按格子下标算——上一行有个 rowspan=2 的格子，
 *  下一行的第一个格子在网格里是第 2 列，按下标算会整体左移一格。 */
function layout(rows: RawCell[][]): HtmlTableData {
  const grid: ({ rowspan: number; colspan: number } | null)[][] = [];
  const texts: string[][] = [];
  const align: string[] = [];

  rows.forEach((cells, rowIndex) => {
    grid[rowIndex] ??= [];
    texts[rowIndex] ??= [];
    let col = 0;
    for (const cell of cells) {
      // 占位的是 null、没占位的是 undefined：`null` 也要跳过，
      // 否则被 rowspan 顶住的槽会被当成空位，后面的格子整体左移
      while (grid[rowIndex][col] !== undefined) col++;
      grid[rowIndex][col] = cell.span;
      texts[rowIndex][col] = cell.text;
      align[col] ||= cell.align;
      for (let dr = 0; dr < cell.span.rowspan; dr++) {
        for (let dc = 0; dc < cell.span.colspan; dc++) {
          if (dr === 0 && dc === 0) continue;
          grid[rowIndex + dr] ??= [];
          texts[rowIndex + dr] ??= [];
          grid[rowIndex + dr][col + dc] = null;
          texts[rowIndex + dr][col + dc] = "";
        }
      }
      col += cell.span.colspan;
    }
  });

  const width = Math.max(...grid.map((row) => row.length));
  for (let row = 0; row < grid.length; row++) {
    grid[row].length = width;
    texts[row].length = width;
    for (let col = 0; col < width; col++) {
      if (grid[row][col] === undefined) grid[row][col] = { rowspan: 1, colspan: 1 };
      if (texts[row][col] === undefined) texts[row][col] = "";
    }
  }
  align.length = width;
  // 首行是 `th` 才算表头：`<tbody>` 里手写的第一行不该被当成表头
  const header = (rows[0]?.[0]?.tag ?? "td") === "th";
  return { rows: texts, align: align.map((value) => value ?? ""), spans: grid, header };
}

/** 单元格里的行内 HTML 还原成 Markdown。
 *
 *  网格里的文本**永远是 Markdown 源码**：这样 GFM 表格与 HTML 表格之间来回切换时，
 *  `**粗体**`、`` `代码` ``、`[文字](链接)` 不会在一次合并之后退化成纯文本。
 *  认不出来的标签只留文字（比如带 class 的 `<span>`），这是有意的取舍。 */
function inlineMarkdown(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, " ")
    .replace(
      /<a\b(?=[^>]*data-wiki-target\s*=\s*"([^"]*)")[^>]*>([\s\S]*?)<\/a>/gi,
      (_whole, target: string, text: string) => {
        const alias = textOnly(text);
        return alias && alias !== target ? `[[${target}|${alias}]]` : `[[${target}]]`;
      },
    )
    .replace(
      /<a\b[^>]*href\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi,
      (_whole, href: string, text: string) => `[${textOnly(text)}](${href})`,
    )
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**")
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*")
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, "`$1`")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

function textOnly(raw: string): string {
  return raw.replace(/<[^>]*>/g, "").trim();
}

/** 单元格里的行内 Markdown → HTML（代码 / 链接 / 粗体 / 斜体）。
 *  GFM 单元格存的是原文，换成 HTML 表格后不会再有解析器处理它们。 */
function inlineHtml(raw: string): string {
  const escaped = escapeHtml(raw);
  return escaped
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[\[([^\]]+)\]\]/g, (_whole, inner: string) => {
      const bar = inner.indexOf("|");
      const target = (bar < 0 ? inner : inner.slice(0, bar)).trim();
      const alias = (bar < 0 ? "" : inner.slice(bar + 1)).trim();
      const aliasAttr = alias && alias !== target ? ` data-wiki-alias="${alias}"` : "";
      return (
        `<a class="cm-wikilink" data-talc-link="table" data-wiki-target="${target}"${aliasAttr}` +
        ` href="#wikilink:${encodeURIComponent(target)}">${alias || target}</a>`
      );
    })
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_whole, text: string, href: string) =>
      /^(https?:|mailto:|#|\/|\.)/i.test(href)
        ? `<a class="cm-link" data-talc-link="table" href="${href}">${text}</a>`
        : text,
    )
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** GFM 表格的数据 → HTML 表格数据（每格都是 1×1）。 */
export function fromTableData(rows: string[][], align: string[]): HtmlTableData {
  return {
    rows: rows.map((row) => row.slice()),
    align: align.slice(),
    spans: rows.map((row) => row.map(() => ({ rowspan: 1, colspan: 1 }))),
    header: true,
  };
}

/** 数据 → `<table>` 源码。合并信息写成 rowspan / colspan。 */
export function htmlTable(data: HtmlTableData): string {
  const lines: string[] = ["<table>"];
  if (data.header) {
    lines.push("  <thead>", row(data, 0, "th"), "  </thead>", "  <tbody>");
  } else {
    lines.push("  <tbody>");
  }
  const start = data.header ? 1 : 0;
  data.rows.slice(start).forEach((_, index) => lines.push(row(data, index + start, "td")));
  lines.push("  </tbody>", "</table>");
  return lines.join("\n");
}

function row(data: HtmlTableData, rowIndex: number, tag: "th" | "td"): string {
  const cells = Array.from({ length: widthOf(data) }, (_, col) => cell(data, rowIndex, col, tag))
    .filter(Boolean)
    .join("");
  return `    <tr>${cells}</tr>`;
}

function cell(data: HtmlTableData, rowIndex: number, col: number, tag: "th" | "td"): string {
  const span = data.spans[rowIndex]?.[col];
  if (!span) return "";
  const text = data.rows[rowIndex]?.[col] ?? "";
  const align = data.align[col];
  const attrs = [
    span.rowspan > 1 ? ` rowspan="${span.rowspan}"` : "",
    span.colspan > 1 ? ` colspan="${span.colspan}"` : "",
    align ? ` style="text-align:${align}"` : "",
  ].join("");
  return `<${tag}${attrs}>${inlineHtml(text)}</${tag}>`;
}

/** 合并矩形区域：碰到跨格就把矩形扩到包含整个格子（Word 的行为）。 */
export function merge(data: HtmlTableData, rect: Rect | null): HtmlTableData | null {
  return rect ? mergeGrid(data, rect) : null;
}

/** 拆分：把选区左上角那一格还原成 1×1，空位补空格。 */
export function split(data: HtmlTableData, rect: Rect | null): HtmlTableData | null {
  return rect ? splitGrid(data, anchorOf(data, { row: rect.r1, col: rect.c1 })) : null;
}

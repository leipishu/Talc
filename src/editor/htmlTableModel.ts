/** HTML 表格的数据模型：解析、合并、拆分、生成源码。
 *
 *  与渲染分开：`htmlTable.ts` 只负责把数据画成 DOM 并接上交互，
 *  这里的函数都是纯函数，好测也好读。
 *
 *  GFM 的 `| a | b |` 表达不了跨行跨列，所以"合并单元格"只能换成 HTML 语法；
 *  `fromTableData` 就是那次转换的起点。 */

export interface CellSpan {
  rowspan: number;
  colspan: number;
}

export interface HtmlTableData {
  rows: string[][];
  align: string[];
  /** 与 `rows` 同形：被上方/左侧单元格覆盖的位置是 null */
  spans: (CellSpan | null)[][];
}

export interface Rect {
  r1: number;
  r2: number;
  c1: number;
  c2: number;
}

interface RawCell {
  text: string;
  span: CellSpan;
  align: string;
}

interface Scan {
  rows: RawCell[][];
  current: RawCell[] | null;
  cell: string | null;
  span: CellSpan;
  align: string;
}

/** 把 `<table>` 的源码读成行列 + 合并信息。 */
export function scanHtmlTable(raw: string): HtmlTableData | null {
  const state: Scan = {
    rows: [],
    current: null,
    cell: null,
    span: { rowspan: 1, colspan: 1 },
    align: "",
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
    state.align = /colspan\s*=\s*"?\d/i.test(attrs) ? "center" : "";
    return;
  }
  if (state.cell !== null && state.current) {
    state.current.push({
      text: stripTags(state.cell).trim(),
      span: state.span,
      align: state.align,
    });
    state.cell = null;
  }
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
  const grid: (CellSpan | null)[][] = [];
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
  return { rows: texts, align: align.map((value) => value ?? ""), spans: grid };
}

/** 单元格里的行内标签去掉，`<br>` 折成空格。 */
function stripTags(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** 单元格里的行内 Markdown → HTML（代码 / 链接 / 粗体 / 斜体）。
 *  GFM 单元格存的是原文，换成 HTML 表格后不会再有解析器处理它们。 */
function inlineHtml(raw: string): string {
  const escaped = escapeHtml(raw);
  return escaped
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_whole, text: string, href: string) =>
      /^(https?:|mailto:|#|\/|\.)/i.test(href) ? `<a href="${href}">${text}</a>` : text,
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
  };
}

/** 数据 → `<table>` 源码。合并信息写成 rowspan / colspan。 */
export function htmlTable(data: HtmlTableData): string {
  const lines: string[] = ["<table>", "  <thead>", row(data, 0, "th"), "  </thead>", "  <tbody>"];
  data.rows.slice(1).forEach((_, index) => lines.push(row(data, index + 1, "td")));
  lines.push("  </tbody>", "</table>");
  return lines.join("\n");
}

function row(data: HtmlTableData, rowIndex: number, tag: "th" | "td"): string {
  const cells = (data.rows[rowIndex] ?? [])
    .map((_, col) => cell(data, rowIndex, col, tag))
    .filter(Boolean)
    .join("");
  return `    <tr>${cells}</tr>`;
}

function cell(data: HtmlTableData, rowIndex: number, col: number, tag: "th" | "td"): string {
  const span = data.spans[rowIndex]?.[col];
  if (!span) return "";
  const text = data.rows[rowIndex]?.[col] ?? "";
  const attrs = [
    span.rowspan > 1 ? ` rowspan="${span.rowspan}"` : "",
    span.colspan > 1 ? ` colspan="${span.colspan}"` : "",
  ].join("");
  return `<${tag}${attrs}>${inlineHtml(text)}</${tag}>`;
}

/** 合并矩形区域。区域里只要有一格已经是跨行/跨列，就放弃。 */
export function merge(data: HtmlTableData, rect: Rect | null): HtmlTableData | null {
  if (!rect || (rect.r1 === rect.r2 && rect.c1 === rect.c2)) return null;
  if (!flat(data, rect)) return null;

  const spans = data.spans.map((row) => row.slice());
  const rows = data.rows.map((row) => row.slice());
  for (let row = rect.r1; row <= rect.r2; row++) {
    for (let col = rect.c1; col <= rect.c2; col++) {
      const corner = row === rect.r1 && col === rect.c1;
      spans[row][col] = corner
        ? { rowspan: rect.r2 - rect.r1 + 1, colspan: rect.c2 - rect.c1 + 1 }
        : null;
      if (!corner) rows[row][col] = "";
    }
  }
  return { rows, align: data.align, spans };
}

function flat(data: HtmlTableData, rect: Rect): boolean {
  for (let row = rect.r1; row <= rect.r2; row++) {
    for (let col = rect.c1; col <= rect.c2; col++) {
      const span = data.spans[row]?.[col];
      if (!span || span.rowspan > 1 || span.colspan > 1) return false;
    }
  }
  return true;
}

/** 拆分：把选中的第一格还原成 1×1，空出来的位置补空格。 */
export function split(data: HtmlTableData, rect: Rect | null): HtmlTableData | null {
  if (!rect) return null;
  const span = data.spans[rect.r1]?.[rect.c1];
  if (!span || (span.rowspan === 1 && span.colspan === 1)) return null;

  const spans = data.spans.map((row) => row.slice());
  for (let dr = 0; dr < span.rowspan; dr++) {
    for (let dc = 0; dc < span.colspan; dc++) {
      if (dr === 0 && dc === 0) continue;
      if (spans[rect.r1 + dr]?.[rect.c1 + dc] === null) {
        spans[rect.r1 + dr][rect.c1 + dc] = { rowspan: 1, colspan: 1 };
      }
    }
  }
  spans[rect.r1][rect.c1] = { rowspan: 1, colspan: 1 };
  return { rows: data.rows, align: data.align, spans };
}

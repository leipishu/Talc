import { EditorView, WidgetType } from "@codemirror/view";
import { requestTableExport } from "./tableExport";
import { fromTableData, htmlTable, merge } from "./htmlTableModel";
import { t } from "../i18n";

export interface TableData {
  rows: string[][];
  align: string[];
}

const ALIGN_CYCLE = ["", "left", "center", "right"];

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/** 把 GFM 表格的源码解析成行列。 */
export function parseTable(source: string): TableData | null {
  const lines = source.split("\n").filter((line) => line.trim().length > 0);
  if (lines.length < 2) return null;

  const head = splitRow(lines[0]);
  const delimiter = splitRow(lines[1]);
  if (head.length === 0 || delimiter.length !== head.length) return null;
  if (!delimiter.every((cell) => /^:?-{1,}:?$/.test(cell))) return null;

  const align = delimiter.map((cell) => {
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    if (left) return "left";
    return "";
  });

  const rows = [head, ...lines.slice(2).map(splitRow)];
  return { rows, align };
}

/** 反向序列化。列数取全表最大值，少写的单元格补空，不会丢数据。 */
export function serializeTable(data: TableData): string {
  const width = Math.max(data.align.length, ...data.rows.map((row) => row.length), 1);
  const pad = (cells: string[]) => Array.from({ length: width }, (_, index) => cells[index] ?? "");

  const line = (cells: string[]) => `| ${pad(cells).join(" | ")} |`;
  const delimiter = Array.from({ length: width }, (_, index) => {
    const item = data.align[index] ?? "";
    if (item === "center") return ":---:";
    if (item === "right") return "---:";
    if (item === "left") return ":---";
    return "---";
  });

  return [line(data.rows[0] ?? []), line(delimiter), ...data.rows.slice(1).map(line)].join("\n");
}

function cellAt(node: EventTarget | null): HTMLTableCellElement | null {
  return node instanceof HTMLTableCellElement ? node : null;
}

/** 单元格在整张表里的线性位置：行号 × 列数 + 列号。 */
function cellIndex(cell: HTMLTableCellElement, columns: number): number {
  const row = cell.parentElement as HTMLTableRowElement | null;
  return (row?.rowIndex ?? 0) * columns + cell.cellIndex;
}

function readDom(table: HTMLTableElement): string[][] {
  const rows: string[][] = [];
  table.querySelectorAll("tr").forEach((tr) => {
    rows.push([...tr.querySelectorAll("th,td")].map((cell) => (cell.textContent ?? "").trim()));
  });
  return rows;
}

interface Ctx {
  view: EditorView;
  wrap: HTMLElement;
  table: HTMLTableElement;
  data: TableData;
  from: number;
  to: number;
  original: string;
  active: { row: number; col: number };
  /** 结构改动会重建 widget，旧 DOM 的回调不能再写一次 */
  dead: { value: boolean };
}

function columnsOf(ctx: Ctx): number {
  const first = ctx.table.querySelector("tr");
  return Math.max(ctx.data.align.length, first?.children.length ?? 1, 1);
}

function commit(ctx: Ctx, rows: string[][], align: string[]): void {
  if (ctx.dead.value) return;
  const markdown = serializeTable({ rows, align });
  if (markdown === ctx.original) return;
  ctx.dead.value = true;
  ctx.view.dispatch({ changes: { from: ctx.from, to: ctx.to, insert: markdown } });
}

/** 加行加列这类结构改动：先读回 DOM，再改，再整块写回文档。 */
function structure(ctx: Ctx, mutate: (rows: string[][], align: string[]) => void): void {
  const rows = readDom(ctx.table);
  const align = [...ctx.data.align];
  mutate(rows, align);
  commit(ctx, rows, align);
}

function buildBar(ctx: Ctx): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "cm-table__bar";

  const button = (label: string, title: string, run: () => void) => {
    const item = document.createElement("button");
    item.type = "button";
    item.textContent = label;
    item.title = title;
    // 别让按钮抢走单元格的焦点，否则失焦写回会先跑一步
    item.addEventListener("mousedown", (event) => event.preventDefault());
    item.addEventListener("click", run);
    bar.appendChild(item);
  };

  button("+ 行", "在下方插入一行", () =>
    structure(ctx, (rows) => {
      rows.splice(Math.min(ctx.active.row + 1, rows.length), 0, Array(columnsOf(ctx)).fill(""));
    }),
  );

  button("+ 列", "在右侧插入一列", () =>
    structure(ctx, (rows, align) => {
      const at = Math.min(ctx.active.col + 1, columnsOf(ctx));
      rows.forEach((row) => row.splice(at, 0, ""));
      align.splice(at, 0, "");
    }),
  );

  button("− 行", "删除当前行", () =>
    structure(ctx, (rows) => {
      if (rows.length <= 2) return;
      rows.splice(Math.min(ctx.active.row, rows.length - 1), 1);
    }),
  );

  button("− 列", "删除当前列", () =>
    structure(ctx, (rows, align) => {
      if (columnsOf(ctx) <= 1) return;
      const at = Math.min(ctx.active.col, columnsOf(ctx) - 1);
      rows.forEach((row) => row.splice(at, 1));
      align.splice(at, 1);
    }),
  );

  button("对齐", "切换当前列对齐", () =>
    structure(ctx, (_rows, align) => {
      const at = Math.min(ctx.active.col, align.length - 1);
      const current = ALIGN_CYCLE.indexOf(align[at] ?? "");
      align[at] = ALIGN_CYCLE[(current + 1) % ALIGN_CYCLE.length];
    }),
  );

  button(t("editor.table.toHtmlTitle"), t("editor.table.toHtmlHint"), () => mergeIntoHtml(ctx));

  bar.appendChild(exportButton(ctx));
  return bar;
}

/** 导出这一张表：读回 DOM 再交出去，单元格里刚敲的字不会被落下。
 *  与上面五个"改结构"的按钮不是一类操作，所以拉开一点距离。 */
function exportButton(ctx: Ctx): HTMLButtonElement {
  const dump = document.createElement("button");
  dump.type = "button";
  dump.title = "导出为 Excel（.xlsx）";
  dump.setAttribute("aria-label", "导出为 Excel");
  dump.style.marginLeft = "6px";
  dump.innerHTML =
    '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" ' +
    'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M8 2.4v7.2M5.2 6.8L8 9.6l2.8-2.8"/>' +
    '<path d="M2.8 11.2v1.4a1 1 0 0 0 1 1h8.4a1 1 0 0 0 1-1v-1.4"/></svg>';
  dump.addEventListener("mousedown", (event) => event.preventDefault());
  dump.addEventListener("click", () => {
    requestTableExport(ctx.view, { rows: readDom(ctx.table), align: ctx.data.align });
  });
  return dump;
}

function attachEditing(ctx: Ctx): void {
  const { wrap, table } = ctx;
  const cells = () => [...wrap.querySelectorAll<HTMLTableCellElement>("th,td")];

  const focusCell = (index: number) => {
    const list = cells();
    const target = list[Math.min(Math.max(0, index), list.length - 1)];
    if (!target) return;
    target.focus();
    const range = document.createRange();
    range.selectNodeContents(target);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  wrap.addEventListener("focusin", (event) => {
    const cell = cellAt(event.target);
    if (!cell) return;
    const row = cell.parentElement as HTMLTableRowElement | null;
    ctx.active.row = row?.rowIndex ?? 0;
    ctx.active.col = cell.cellIndex;
  });

  // 表格内部自己处理 Tab / Enter，别让编辑器把光标带出表格
  wrap.addEventListener("keydown", (event) => {
    const cell = cellAt(event.target);
    if (!cell) return;
    const columns = columnsOf(ctx);
    if (event.key === "Tab") {
      event.preventDefault();
      focusCell(cellIndex(cell, columns) + (event.shiftKey ? -1 : 1));
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      focusCell(cellIndex(cell, columns) + columns);
    }
  });

  // 粘贴只取纯文本，避免把网页样式带进来
  wrap.addEventListener("paste", (event) => {
    const text = event.clipboardData?.getData("text/plain");
    if (text === undefined) return;
    event.preventDefault();
    document.execCommand("insertText", false, text.replace(/\r?\n/g, " "));
  });

  // 点表格不要被编辑器当成"把光标放进被替换的范围"
  wrap.addEventListener("mousedown", (event) => event.stopPropagation());

  wrap.addEventListener("focusout", (event) => {
    if (ctx.dead.value) return;
    const next = event.relatedTarget as Node | null;
    if (next && wrap.contains(next)) return;
    commit(ctx, readDom(table), ctx.data.align);
  });
}

/** 直观模式下的表格：渲染成真表格，单元格可直接编辑。
 *  结构改动立刻写回文档让 widget 重建；纯文字改动等到失焦再写。 */
export class TableWidget extends WidgetType {
  constructor(
    readonly data: TableData,
    readonly from: number,
    readonly to: number,
    readonly original: string,
  ) {
    super();
  }

  override eq(other: TableWidget): boolean {
    return (
      other.from === this.from &&
      other.to === this.to &&
      other.original === this.original &&
      JSON.stringify(other.data) === JSON.stringify(this.data)
    );
  }

  override ignoreEvent(): boolean {
    return true;
  }

  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "cm-table";

    const table = document.createElement("table");

    const build = (cells: string[], header: boolean) => {
      const row = document.createElement("tr");
      cells.forEach((text, index) => {
        const cell = document.createElement(header ? "th" : "td");
        cell.textContent = text;
        cell.contentEditable = "true";
        cell.spellcheck = false;
        const align = this.data.align[index];
        if (align) cell.style.textAlign = align;
        row.appendChild(cell);
      });
      return row;
    };

    const head = document.createElement("thead");
    head.appendChild(build(this.data.rows[0], true));
    const body = document.createElement("tbody");
    this.data.rows.slice(1).forEach((cells) => body.appendChild(build(cells, false)));
    table.append(head, body);
    // 横向滚动交给内层：外层要留纵向 padding 当间距，滚动条不能被推到间距下面
    const scroll = document.createElement("div");
    scroll.className = "cm-table__scroll";
    scroll.appendChild(table);
    wrap.appendChild(scroll);

    const ctx: Ctx = {
      view,
      wrap,
      table,
      data: this.data,
      from: this.from,
      to: this.to,
      original: this.original,
      active: { row: 0, col: 0 },
      dead: { value: false },
    };

    wrap.appendChild(buildBar(ctx));
    attachEditing(ctx);
    return wrap;
  }
}

/** 把这张 GFM 表格转成 HTML，并合并当前格与右邻格。
 *
 *  markdown 的 `| a | b |` 表达不了跨行跨列，所以合并只能换语法。
 *  这是"改语法"的动作，先说清楚再动手。 */
function mergeIntoHtml(ctx: Ctx): void {
  if (!window.confirm(t("editor.table.toHtml"))) return;
  const rows = readDom(ctx.table);
  const columns = columnsOf(ctx);
  const next = fromTableData(rows, [...ctx.data.align]);
  const from = Math.min(ctx.active.col, columns - 1);
  const merged = merge(next, {
    r1: ctx.active.row,
    r2: ctx.active.row,
    c1: from,
    c2: Math.min(from + 1, columns - 1),
  });
  ctx.dead.value = true;
  ctx.view.dispatch({
    changes: { from: ctx.from, to: ctx.to, insert: htmlTable(merged ?? next) },
  });
}

import { WidgetType } from "@codemirror/view";
import type { EditorView } from "@codemirror/view";
import { revealHtml } from "./htmlReveal";
import { htmlTable, merge, split } from "./htmlTableModel";
import type { HtmlTableData, Rect } from "./htmlTableModel";
import { t } from "../i18n";

/** HTML 表格的渲染体：只读表格 + 拖选 + 合并 / 拆分 / 源码。
 *
 *  和 GFM 的 `TableWidget` 分工不同：那边把单元格改动映射回 `| a | b |`
 *  的源码；HTML 表格的源码是标签，映射不成立，所以这里的编辑动作是
 *  **改整块源码**——合并 / 拆分之后重新生成 `<table>`，一次替换。
 *
 *  单元格不可直接编辑：HTML 表格的"编辑"就是改标签，交给"源码"胶囊。 */
export class HtmlTableWidget extends WidgetType {
  constructor(
    private readonly data: HtmlTableData,
    private readonly from: number,
    private readonly to: number,
  ) {
    super();
  }

  override eq(other: HtmlTableWidget): boolean {
    return other.from === this.from && other.to === this.to;
  }

  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "cm-table";

    const table = document.createElement("table");
    const head = document.createElement("thead");
    head.append(this.buildRow(0, "th"));
    const body = document.createElement("tbody");
    this.data.rows.slice(1).forEach((_, index) => body.append(this.buildRow(index + 1, "td")));
    table.append(head, body);

    const scroll = document.createElement("div");
    scroll.className = "cm-table__scroll";
    scroll.append(table);
    wrap.append(scroll);

    const picked = new Selection(table);
    wrap.append(this.buildBar(view, picked));
    return wrap;
  }

  private buildBar(view: EditorView, picked: Selection): HTMLElement {
    const bar = document.createElement("div");
    bar.className = "cm-table__bar";

    const button = (label: string, title: string, run: () => void) => {
      const item = document.createElement("button");
      item.type = "button";
      item.textContent = label;
      item.title = title;
      item.addEventListener("mousedown", (event) => event.preventDefault());
      item.addEventListener("click", run);
      bar.append(item);
    };

    button(t("editor.html.merge"), t("editor.html.mergeHint"), () => {
      const next = merge(this.data, picked.rect());
      if (next) this.write(view, next);
    });
    button(t("editor.html.split"), t("editor.html.splitHint"), () => {
      const next = split(this.data, picked.rect());
      if (next) this.write(view, next);
    });
    button(t("editor.html.source"), t("editor.html.sourceHint"), () => {
      view.dispatch({ effects: revealHtml.of({ from: this.from, to: this.to }) });
    });
    return bar;
  }

  private write(view: EditorView, next: HtmlTableData): void {
    view.dispatch({ changes: { from: this.from, to: this.to, insert: htmlTable(next) } });
  }

  private buildRow(row: number, tag: "th" | "td"): HTMLElement {
    const tr = document.createElement("tr");
    this.data.rows[row]?.forEach((text, col) => {
      const span = this.data.spans[row]?.[col];
      if (!span) return;
      const cell = document.createElement(tag);
      cell.textContent = text;
      cell.dataset.row = String(row);
      cell.dataset.col = String(col);
      if (span.rowspan > 1) cell.rowSpan = span.rowspan;
      if (span.colspan > 1) cell.colSpan = span.colspan;
      const align = this.data.align[col];
      if (align) cell.style.textAlign = align;
      tr.append(cell);
    });
    return tr;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

/** 单元格拖选：按下起点、拖到哪算哪，矩形范围。 */
class Selection {
  private anchor: { row: number; col: number } | null = null;

  constructor(private readonly table: HTMLElement) {
    table.addEventListener("mousedown", (event) => {
      const cell = (event.target as HTMLElement).closest("td, th") as HTMLElement | null;
      if (!cell) return;
      event.preventDefault();
      this.anchor = point(cell);
      this.paint(this.anchor);
    });
    table.addEventListener("mousemove", (event) => {
      if (!this.anchor) return;
      const cell = (event.target as HTMLElement).closest("td, th") as HTMLElement | null;
      if (!cell) return;
      this.paint(point(cell));
    });
    document.addEventListener("mouseup", () => {
      this.anchor = null;
    });
  }

  rect(): Rect | null {
    const cells = [...this.table.querySelectorAll<HTMLElement>("td.is-sel, th.is-sel")];
    if (cells.length === 0) return null;
    const points = cells.map(point);
    return {
      r1: Math.min(...points.map((item) => item.row)),
      r2: Math.max(...points.map((item) => item.row)),
      c1: Math.min(...points.map((item) => item.col)),
      c2: Math.max(...points.map((item) => item.col)),
    };
  }

  private paint(end: { row: number; col: number }): void {
    const anchor = this.anchor;
    if (!anchor) return;
    for (const cell of this.table.querySelectorAll<HTMLElement>("td, th")) {
      const { row, col } = point(cell);
      const on =
        row >= Math.min(anchor.row, end.row) &&
        row <= Math.max(anchor.row, end.row) &&
        col >= Math.min(anchor.col, end.col) &&
        col <= Math.max(anchor.col, end.col);
      cell.classList.toggle("is-sel", on);
    }
  }
}

function point(cell: HTMLElement): { row: number; col: number } {
  return { row: Number(cell.dataset.row ?? 0), col: Number(cell.dataset.col ?? 0) };
}

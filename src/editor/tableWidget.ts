import { EditorView, WidgetType } from "@codemirror/view";

export interface TableData {
  rows: string[][];
  align: string[];
}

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

/** 反向序列化，写回文档时保持对齐标记。 */
export function serializeTable(data: TableData): string {
  const line = (cells: string[]) =>
    `| ${data.rows[0].map((_, index) => cells[index] ?? "").join(" | ")} |`;
  const delimiter = data.align.map((item) =>
    item === "center" ? ":---:" : item === "right" ? "---:" : item === "left" ? ":---" : "---",
  );
  return [line(data.rows[0]), line(delimiter), ...data.rows.slice(1).map(line)].join("\n");
}

/** 直观模式下的表格：渲染成真表格，单元格可直接编辑，失焦时写回 markdown。 */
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
    wrap.appendChild(table);

    // 点击表格不要被编辑器当成"把光标放进被替换的范围"
    wrap.addEventListener("mousedown", (event) => event.stopPropagation());

    wrap.addEventListener("focusout", (event) => {
      const next = event.relatedTarget as Node | null;
      if (next && wrap.contains(next)) return;
      const rows: string[][] = [];
      wrap.querySelectorAll("tr").forEach((row) => {
        rows.push(
          [...row.querySelectorAll("th,td")].map((cell) => (cell.textContent ?? "").trim()),
        );
      });
      const markdown = serializeTable({ rows, align: this.data.align });
      if (markdown === this.original) return;
      view.dispatch({ changes: { from: this.from, to: this.to, insert: markdown } });
    });

    return wrap;
  }
}

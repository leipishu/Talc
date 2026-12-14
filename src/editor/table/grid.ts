/** 表格网格内核：类型、不变量、合并与拆分。
 *
 *  以前 GFM 表格（`TableData`，没有跨度）与 HTML 表格（`HtmlTableData`，有跨度）
 *  是两套模型、两套操作，于是"能改结构"和"能改文字"被拆到两个组件里：
 *  合并完的表格反而不可编辑。这里把它们收成一套网格，行列操作见 `gridOps.ts`。
 *
 *  约定：`spans[r][c] === null` 表示这一格被上方/左侧的格子覆盖，
 *  文本只存在锚点格上，被覆盖的位置恒为 `""`。 */

export interface CellSpan {
  rowspan: number;
  colspan: number;
}

export interface TablePoint {
  row: number;
  col: number;
}

export interface TableRect {
  r1: number;
  r2: number;
  c1: number;
  c2: number;
}

export interface TableGrid {
  rows: string[][];
  /** 按列，`""` | `"left"` | `"center"` | `"right"` */
  align: string[];
  spans: (CellSpan | null)[][];
  /** 首行是不是表头。GFM 恒为 true（语法要求分隔行），HTML 表格才可能为 false */
  header: boolean;
}

export function emptySpan(): CellSpan {
  return { rowspan: 1, colspan: 1 };
}

export function widthOf(grid: TableGrid): number {
  return Math.max(grid.align.length, ...grid.rows.map((row) => row.length), 1);
}

/** 深拷贝。跨度的对象必须逐格复制，否则一次 `rowspan += 1` 会改到原表。 */
export function cloneGrid(grid: TableGrid): TableGrid {
  return {
    rows: grid.rows.map((row) => row.slice()),
    align: grid.align.slice(),
    spans: grid.spans.map((row) => row.map((span) => (span ? { ...span } : null))),
    header: grid.header,
  };
}

function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(value, max));
}

/** 覆盖 `point` 的锚点。点在被覆盖的槽位上时归位到真正的格子。 */
export function anchorOf(grid: TableGrid, point: TablePoint): TablePoint {
  const row = clamp(point.row, grid.rows.length - 1);
  const col = clamp(point.col, widthOf(grid) - 1);
  if (grid.spans[row]?.[col]) return { row, col };

  for (let r = row; r >= 0; r--) {
    for (let c = col; c >= 0; c--) {
      const span = grid.spans[r]?.[c];
      if (!span) continue;
      if (r + span.rowspan > row && c + span.colspan > col) return { row: r, col: c };
    }
  }
  return { row, col };
}

/** 锚点占的矩形。 */
export function rectOf(grid: TableGrid, point: TablePoint): TableRect {
  const anchor = anchorOf(grid, point);
  const span = grid.spans[anchor.row]?.[anchor.col] ?? emptySpan();
  return {
    r1: anchor.row,
    r2: anchor.row + span.rowspan - 1,
    c1: anchor.col,
    c2: anchor.col + span.colspan - 1,
  };
}

/** 把矩形扩到包含它碰到的每一个跨格。
 *
 *  Word 的合并不会把合并格切一半：选区压到一个跨格边上时，整个格子进来。
 *  不扩的话，矩形内的覆盖槽位会让合并后的几何自相矛盾。 */
export function expandRect(grid: TableGrid, rect: TableRect): TableRect {
  const next: TableRect = {
    r1: Math.min(rect.r1, rect.r2),
    r2: Math.max(rect.r1, rect.r2),
    c1: Math.min(rect.c1, rect.c2),
    c2: Math.max(rect.c1, rect.c2),
  };

  let grew = true;
  while (grew) {
    grew = false;
    for (let row = next.r1; row <= next.r2; row++) {
      for (let col = next.c1; col <= next.c2; col++) {
        const area = rectOf(grid, { row, col });
        if (area.r1 < next.r1) {
          next.r1 = area.r1;
          grew = true;
        }
        if (area.r2 > next.r2) {
          next.r2 = area.r2;
          grew = true;
        }
        if (area.c1 < next.c1) {
          next.c1 = area.c1;
          grew = true;
        }
        if (area.c2 > next.c2) {
          next.c2 = area.c2;
          grew = true;
        }
      }
    }
  }
  return next;
}

/** 合并矩形区域，文本按阅读顺序用空格拼在左上角。
 *
 *  旧实现把非左上角格子的文本直接丢掉，合并一次就少一段内容。 */
export function merge(grid: TableGrid, rect: TableRect): TableGrid | null {
  const area = expandRect(grid, rect);
  if (area.r1 === area.r2 && area.c1 === area.c2) return null;

  const next = cloneGrid(grid);
  const text = textsIn(grid, area).join(" ");
  for (let row = area.r1; row <= area.r2; row++) {
    for (let col = area.c1; col <= area.c2; col++) {
      const corner = row === area.r1 && col === area.c1;
      next.spans[row][col] = corner ? spanOf(area) : null;
      next.rows[row][col] = corner ? text : "";
    }
  }
  return next;
}

function spanOf(area: TableRect): CellSpan {
  return { rowspan: area.r2 - area.r1 + 1, colspan: area.c2 - area.c1 + 1 };
}

/** 区域里所有锚点的文本，按阅读顺序。 */
function textsIn(grid: TableGrid, area: TableRect): string[] {
  const texts: string[] = [];
  for (let row = area.r1; row <= area.r2; row++) {
    for (let col = area.c1; col <= area.c2; col++) {
      if (!grid.spans[row]?.[col]) continue;
      const text = grid.rows[row]?.[col]?.trim() ?? "";
      if (text) texts.push(text);
    }
  }
  return texts;
}

/** 拆分：锚点还原成 1×1，被它覆盖的槽位补成空格子。文本留在左上角。 */
export function split(grid: TableGrid, point: TablePoint): TableGrid | null {
  const anchor = anchorOf(grid, point);
  const span = grid.spans[anchor.row]?.[anchor.col];
  if (!span || (span.rowspan === 1 && span.colspan === 1)) return null;

  const next = cloneGrid(grid);
  for (let dr = 0; dr < span.rowspan; dr++) {
    for (let dc = 0; dc < span.colspan; dc++) {
      if (dr === 0 && dc === 0) continue;
      const row = anchor.row + dr;
      const col = anchor.col + dc;
      if (!next.spans[row] || !next.rows[row]) continue;
      next.spans[row][col] = emptySpan();
      next.rows[row][col] = "";
    }
  }
  next.spans[anchor.row][anchor.col] = emptySpan();
  return normalize(next);
}

/** 兜底：把越界的跨度收回来，被覆盖的位置清空文本，补齐矩形。
 *
 *  行列增删之后几何可能暂时不自洽（比如删掉一行让 `rowspan` 越界），
 *  所有出口都过一遍这里，调用方就不必各自检查。 */
interface Sheet {
  rows: string[][];
  spans: (CellSpan | null)[][];
  claimed: boolean[][];
}

/** 把锚点覆盖的槽位标成 null 并清空文本。 */
function claim(sheet: Sheet, row: number, col: number, span: CellSpan): void {
  for (let dr = 0; dr < span.rowspan; dr++) {
    for (let dc = 0; dc < span.colspan; dc++) {
      sheet.claimed[row + dr][col + dc] = true;
      if (dr === 0 && dc === 0) continue;
      sheet.spans[row + dr][col + dc] = null;
      sheet.rows[row + dr][col + dc] = "";
    }
  }
}

export function normalize(grid: TableGrid): TableGrid {
  const width = widthOf(grid);
  const rows = grid.rows.map((row) => Array.from({ length: width }, (_, col) => row[col] ?? ""));
  const spans = rows.map((_, index) =>
    Array.from({ length: width }, (_, col) => {
      const span = grid.spans[index]?.[col];
      return span === undefined ? emptySpan() : span === null ? null : { ...span };
    }),
  );
  const claimed = rows.map((line) => Array.from({ length: line.length }, () => false));

  for (let row = 0; row < rows.length; row++) {
    for (let col = 0; col < width; col++) {
      const span = spans[row][col];
      // 这一格已经被上面的合并格占了（锚点先到先得），后面的锚点让位
      if (claimed[row][col] || !span) continue;
      span.rowspan = Math.max(1, Math.min(span.rowspan, rows.length - row));
      span.colspan = Math.max(1, Math.min(span.colspan, width - col));
      claim({ rows, spans, claimed }, row, col, span);
    }
  }

  // 删行删列之后可能留下"没人覆盖、也不是锚点"的孤儿槽位：
  // 补成空格子，否则渲染出来是一块空洞
  for (let row = 0; row < rows.length; row++) {
    for (let col = 0; col < width; col++) {
      if (!claimed[row][col]) spans[row][col] = emptySpan();
    }
  }
  return { rows, align: grid.align.slice(0, width), spans, header: grid.header };
}

export function hasSpans(grid: TableGrid): boolean {
  return grid.spans.some((row) =>
    row.some((span) => span !== null && (span.rowspan > 1 || span.colspan > 1)),
  );
}

/** 网格指纹：结构操作的焦点恢复靠它认领"这是同一张表"。
 *  文本也进指纹——纯文字提交不重建 DOM，只有重建时才需要它。 */
export function gridSignature(grid: TableGrid): string {
  return JSON.stringify([grid.header, grid.align, grid.rows, grid.spans]);
}

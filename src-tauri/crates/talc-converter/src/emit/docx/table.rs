//! 表格：列宽估算、表头底色、单元格对齐。

use docx_rs::{
    Shading, Table, TableBorder, TableBorderPosition, TableBorders, TableCell, TableRow,
    VMergeType, WidthType,
};

use crate::ir::{Align, CellSpan, Table as IrTable};

use super::blocks::Emit;

/// 单元格左右内边距（twips），与 Word 默认的 108 一致。
const CELL_PAD: i32 = 108;
/// 单列最小宽度：15mm，再窄中文就换行了。
const MIN_COLUMN: i32 = 850;

pub(super) fn build(emit: &mut Emit, table: &IrTable) -> Table {
    let columns = table.columns();
    let widths = column_widths(table, columns, emit.content);
    let grid: Vec<usize> = widths.iter().map(|value| *value as usize).collect();

    let mut rows: Vec<TableRow> = Vec::new();
    if !table.head.is_empty() {
        rows.push(TableRow::new(cells_of(emit, table, 0, &grid, true)).cant_split());
    }
    for index in 0..table.rows.len() {
        rows.push(TableRow::new(cells_of(
            emit,
            table,
            index + 1,
            &grid,
            false,
        )));
    }

    let border = |position: TableBorderPosition| {
        TableBorder::new(position)
            .size(4)
            .color(emit.theme.stroke.hex())
    };
    let borders = TableBorders::with_empty()
        .set(border(TableBorderPosition::Top))
        .set(border(TableBorderPosition::Bottom))
        .set(border(TableBorderPosition::InsideH));

    Table::new(rows)
        .width(emit.content as usize, WidthType::Dxa)
        .set_grid(grid)
        // 固定布局：不写它 Word 会按内容自动调列宽，我们算好的比例就白算了
        .layout(docx_rs::TableLayoutType::Fixed)
        .set_borders(borders)
        // 默认内边距只有 55 twips，中英混排时相邻列几乎贴在一起
        .margins(
            docx_rs::TableCellMargins::new()
                .margin_left(108, WidthType::Dxa)
                .margin_right(108, WidthType::Dxa),
        )
}

/// 列宽：按内容宽度估算再归一到版心。宁可窄一点换行，也不要横向溢出。
fn column_widths(table: &IrTable, columns: usize, content: i32) -> Vec<i32> {
    let mut weights = vec![1_i32; columns];
    let mut weigh = |cells: &[Vec<crate::ir::Inline>]| {
        for (index, cell) in cells.iter().enumerate() {
            if index >= columns {
                break;
            }
            let text = crate::ir::flatten(cell);
            let width = text.chars().map(char_width).sum::<i32>() + CELL_PAD * 2;
            weights[index] = weights[index].max(width);
        }
    };
    weigh(&table.head);
    for row in &table.rows {
        weigh(row);
    }

    let total: i32 = weights.iter().sum();
    let usable = content.max(MIN_COLUMN * columns as i32);
    let mut widths: Vec<i32> = weights
        .iter()
        .map(|weight| (usable * weight / total.max(1)).max(MIN_COLUMN))
        .collect();

    // 取整后可能超出版心几 twips：从最宽的那一列里扣掉
    let sum: i32 = widths.iter().sum();
    if sum > usable {
        if let Some((index, _)) = widths.iter().enumerate().max_by_key(|(_, value)| **value) {
            widths[index] -= sum - usable;
        }
    }
    widths
}

/// 中文按两个西文字符算。
fn char_width(ch: char) -> i32 {
    if ch.is_ascii() {
        7
    } else {
        14
    }
}

/// 一行单元格。合并信息翻译成 Word 的两组属性：
///   - `colspan` → `w:gridSpan`（横向合并）；
///   - `rowspan` → 第一格 `w:vMerge restart`，被覆盖的格子 `w:vMerge continue`
///     （纵向合并要求被覆盖的格子仍然存在，只是不画内容）。
fn cells_of(
    emit: &mut Emit,
    table: &IrTable,
    row: usize,
    grid: &[usize],
    header: bool,
) -> Vec<TableCell> {
    let columns = table.columns();
    let mut cells = Vec::new();

    for index in 0..columns {
        // markdown 表格没有合并信息（`spans` 是空表）：每一格都是 1×1。
        // 不区分这一点，整张表会被当成"全被覆盖"，导出成一张空白表格。
        let span = if table.spans.is_empty() {
            Some(CellSpan {
                rowspan: 1,
                colspan: 1,
            })
        } else {
            table
                .spans
                .get(row)
                .and_then(|line| line.get(index))
                .copied()
                .flatten()
        };
        let Some(span) = span else {
            // 被左边跨列的格子盖住：这一格在 Word 里根本不存在（gridSpan 已经占了）
            if covered_from_left(table, row, index) {
                continue;
            }
            // 被上面跨行的格子盖住：仍然要占一格，只写 vMerge continue
            let width = grid.get(index).copied().unwrap_or(0);
            cells.push(
                TableCell::new()
                    .width(width, WidthType::Dxa)
                    .vertical_merge(VMergeType::Continue)
                    .add_paragraph(docx_rs::Paragraph::new()),
            );
            continue;
        };

        let width = grid
            .iter()
            .skip(index)
            .take(span.colspan)
            .sum::<usize>()
            .max(MIN_COLUMN as usize);
        let align = table.align.get(index).copied().unwrap_or(Align::None);
        let inlines: &[crate::ir::Inline] = if header {
            table.head.get(index).map(Vec::as_slice).unwrap_or(&[])
        } else {
            table
                .rows
                .get(row - 1)
                .and_then(|line| line.get(index))
                .map(Vec::as_slice)
                .unwrap_or(&[])
        };
        let paragraph = emit.cell_paragraph(inlines, align, header);

        let mut cell = TableCell::new()
            .width(width, WidthType::Dxa)
            .add_paragraph(paragraph);
        if span.colspan > 1 {
            cell = cell.grid_span(span.colspan);
        }
        if span.rowspan > 1 {
            cell = cell.vertical_merge(VMergeType::Restart);
        }
        if header {
            cell = cell.shading(Shading::new().fill(emit.theme.inset.hex()));
        }
        cells.push(cell);
    }
    cells
}

/// 这一格是不是被左边某个 `colspan` 盖住的。
fn covered_from_left(table: &IrTable, row: usize, col: usize) -> bool {
    let Some(line) = table.spans.get(row) else {
        return false;
    };
    let mut at = col;
    while at > 0 {
        at -= 1;
        match line.get(at).copied().flatten() {
            Some(span) => return at + span.colspan > col,
            // 继续往左找：中间那些也是被盖住的
            None => continue,
        }
    }
    false
}

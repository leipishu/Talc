//! 表格：列宽估算、表头底色、单元格对齐。

use docx_rs::{
    Shading, Table, TableBorder, TableBorderPosition, TableBorders, TableCell, TableRow, WidthType,
};

use crate::ir::{Align, Table as IrTable};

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
        let mut cells = Vec::new();
        for (index, width) in grid.iter().enumerate().take(columns) {
            let align = table.align.get(index).copied().unwrap_or(Align::None);
            let inlines = table.head.get(index);
            let paragraph = match inlines {
                Some(inlines) => emit.cell_paragraph(inlines, align, true),
                None => emit.cell_paragraph(&[], align, true),
            };
            cells.push(
                TableCell::new()
                    .width(*width, WidthType::Dxa)
                    .shading(Shading::new().fill(emit.theme.inset.hex()))
                    .add_paragraph(paragraph),
            );
        }
        rows.push(TableRow::new(cells).cant_split());
    }

    for row in &table.rows {
        let mut cells = Vec::new();
        for (index, width) in grid.iter().enumerate().take(columns) {
            let align = table.align.get(index).copied().unwrap_or(Align::None);
            let paragraph = match row.get(index) {
                Some(inlines) => emit.cell_paragraph(inlines, align, false),
                None => emit.cell_paragraph(&[], align, false),
            };
            cells.push(
                TableCell::new()
                    .width(*width, WidthType::Dxa)
                    .add_paragraph(paragraph),
            );
        }
        rows.push(TableRow::new(cells));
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

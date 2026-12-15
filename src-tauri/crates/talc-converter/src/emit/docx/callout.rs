//! Callout：在 Word 里画成「1×1 表格 + 左侧色条 + 底色」。
//!
//! 不用段落边框：跨页时段落边框会被切成两截，表格行能自然跨页，框看起来才完整。

use docx_rs::{
    DocumentChild, Run, Shading, TableCell, TableCellBorder, TableCellBorderPosition,
    TableCellBorders,
};

use crate::ir::{Block, CalloutKind};

use super::blocks::Emit;
use super::half_points;

pub(super) fn build(emit: &mut Emit, kind: CalloutKind, blocks: &[Block]) -> TableCell {
    let tone = emit.theme.callout(kind);
    let wash = emit.theme.callout_wash(kind);
    let title = emit.labels.of(kind).to_string();
    let glyph = kind.glyph();

    let mut cell = TableCell::new().shading(Shading::new().fill(wash.hex()));
    cell = cell.set_borders(
        TableCellBorders::with_empty().set(
            TableCellBorder::new(TableCellBorderPosition::Left)
                .size(24)
                .color(tone.hex()),
        ),
    );

    // 标题行：几何字形 + 类型名，颜色与色条一致
    let heading = docx_rs::Paragraph::new()
        .line_spacing(super::line_spacing(&emit.theme))
        .add_run(
            Run::new()
                .add_text(format!("{glyph} {title}"))
                .bold()
                .size(half_points(emit.theme.body_pt))
                .color(tone.hex()),
        );
    cell = cell.add_paragraph(heading);

    for child in emit.blocks_into(blocks) {
        cell = match child {
            DocumentChild::Paragraph(paragraph) => cell.add_paragraph(*paragraph),
            DocumentChild::Table(table) => cell.add_table(*table),
            _ => cell,
        };
    }
    cell
}

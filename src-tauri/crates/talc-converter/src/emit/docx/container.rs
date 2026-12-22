//! `:::` 容器：在 Word 里画成「1×1 表格 + 四边浅描边 + 浅底色」。
//!
//! Word 表格单元格不支持圆角，用四边描边近似应用内的圆角浅底框；标题与正文
//! 都是可编辑的 Word 原生段落，底色与边框不随编辑改变。

use docx_rs::{
    DocumentChild, Run, Shading, TableCell, TableCellBorder, TableCellBorderPosition,
    TableCellBorders,
};

use crate::ir::{Block, ContainerKind};

use super::blocks::Emit;
use super::half_points;

pub(super) fn build(
    emit: &mut Emit,
    kind: ContainerKind,
    title: Option<&str>,
    blocks: &[Block],
) -> TableCell {
    let tone = emit.theme.container(kind);
    let wash = emit.theme.container_wash(kind);
    let border = emit.theme.container_border(kind);
    let title = title
        .map(str::to_owned)
        .unwrap_or_else(|| emit.labels.of_container(kind).to_owned());

    let mut cell = TableCell::new().shading(Shading::new().fill(wash.hex()));
    cell = cell.set_borders(
        TableCellBorders::with_empty()
            .set(
                TableCellBorder::new(TableCellBorderPosition::Top)
                    .size(6)
                    .color(border.hex()),
            )
            .set(
                TableCellBorder::new(TableCellBorderPosition::Bottom)
                    .size(6)
                    .color(border.hex()),
            )
            .set(
                TableCellBorder::new(TableCellBorderPosition::Left)
                    .size(6)
                    .color(border.hex()),
            )
            .set(
                TableCellBorder::new(TableCellBorderPosition::Right)
                    .size(6)
                    .color(border.hex()),
            ),
    );

    let heading = docx_rs::Paragraph::new()
        .line_spacing(super::line_spacing(&emit.theme))
        .add_run(
            Run::new()
                .add_text(title)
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

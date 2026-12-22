//! Callout：在 Word 里画成「1×1 表格 + 左侧色条 + 底色」。
//!
//! 不用段落边框：跨页时段落边框会被切成两截，表格行能自然跨页，框看起来才完整。
//! 标题行由「Octicon 图片 + 可编辑标题文字」两个 run 组成：图标与应用内一致，
//! 标题和正文都是 Word 原生可编辑段落，底色与色条不随编辑而变。

use docx_rs::{
    DocumentChild, Run, Shading, TableCell, TableCellBorder, TableCellBorderPosition,
    TableCellBorders,
};

use crate::ir::{Block, CalloutKind};

use super::blocks::Emit;
use super::half_points;

/// 16px 图标按 96dpi 折算的 EMU，与 10.5pt 正文高度协调。
const ICON_EMU: u32 = 16 * 9525;

pub(super) fn build(emit: &mut Emit, kind: CalloutKind, blocks: &[Block]) -> TableCell {
    let tone = emit.theme.callout(kind);
    let wash = emit.theme.callout_wash(kind);
    let title = emit.labels.of(kind).to_string();

    let mut cell = TableCell::new().shading(Shading::new().fill(wash.hex()));
    cell = cell.set_borders(
        TableCellBorders::with_empty().set(
            TableCellBorder::new(TableCellBorderPosition::Left)
                .size(24)
                .color(tone.hex()),
        ),
    );

    // 标题行：Octicon 图标 + 类型名，颜色与色条一致；文字仍可直接在 Word 中编辑。
    let mut heading = docx_rs::Paragraph::new().line_spacing(super::line_spacing(&emit.theme));
    heading = heading.add_run(
        Run::new().add_image(
            docx_rs::Pic::new_with_dimensions(crate::icons::png(kind).to_vec(), 16, 16)
                .size(ICON_EMU, ICON_EMU),
        ),
    );
    heading = heading.add_run(
        Run::new()
            .add_text(format!(" {title}"))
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

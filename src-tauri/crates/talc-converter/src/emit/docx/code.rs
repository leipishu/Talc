//! 代码块：底色表格 + 语言标签 + 逐 token 着色的 run。
//!
//! 以前只输出等宽黑字，导出的 Word 里所有语言长得一样，读者分不清
//! `rust` 与 `bash`。高亮在 `emit::highlight` 里算一次，三个后端共用。

use docx_rs::{
    BreakType, LineSpacing, LineSpacingType, Paragraph, Run, Shading, Table, TableBorders,
    TableCell, TableRow, WidthType,
};

use crate::theme::Theme;

use super::half_points;
use super::inline::code_fonts;
use crate::emit::highlight;

/// `content` 是版心宽度（twips）：代码块占满一行。
pub(super) fn block(theme: &Theme, content: i32, lang: Option<&str>, text: &str) -> Table {
    let mut cell = TableCell::new().shading(Shading::new().fill(theme.inset.hex()));
    if let Some(lang) = lang {
        cell = cell.add_paragraph(
            Paragraph::new().add_run(
                Run::new()
                    .add_text(lang)
                    .fonts(code_fonts())
                    .size(half_points(theme.code_pt * 0.82))
                    .color(theme.muted.hex()),
            ),
        );
    }

    let mut paragraph = Paragraph::new().line_spacing(
        LineSpacing::new()
            .line(240)
            .line_rule(LineSpacingType::Auto)
            .before(0)
            .after(0),
    );
    for (index, spans) in highlight::lines(lang, text).iter().enumerate() {
        if index > 0 {
            paragraph = paragraph.add_run(Run::new().add_break(BreakType::TextWrapping));
        }
        if spans.is_empty() {
            paragraph = paragraph.add_run(Run::new().add_text(" "));
            continue;
        }
        for span in spans {
            let color = span.color.clone().unwrap_or_else(|| theme.ink.hex());
            paragraph = paragraph.add_run(
                Run::new()
                    .add_text(&span.text)
                    .fonts(code_fonts())
                    .size(half_points(theme.code_pt))
                    .color(color),
            );
        }
    }

    Table::new(vec![TableRow::new(vec![cell.add_paragraph(paragraph)])])
        .width(content as usize, WidthType::Dxa)
        .set_grid(vec![content as usize])
        .set_borders(TableBorders::with_empty())
}

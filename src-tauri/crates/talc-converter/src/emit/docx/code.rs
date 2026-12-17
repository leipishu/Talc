//! 代码块：底色表格 + 语言标签 + 逐 token 着色的 run。
//!
//! 以前只输出等宽黑字，导出的 Word 里所有语言长得一样，读者分不清
//! `rust` 与 `bash`。高亮在 `emit::highlight` 里算一次，三个后端共用。
//!
//! 这一行刻意不调用 `TableRow::cant_split()`：长代码要能跨页，
//! 单元格的底色与四边边框会在 Word 的每一页碎片上重画，保持完整方框。
//! 若哪天为了"排版整齐"给这行加了 cant_split，长代码会被挤到下一页，
//! 上一页留下大片空白——这是回归，不是改进。
//!
//! 每行还各占一个段落，而不是塞进一段里用 `<w:br/>` 换行：前者给了 Word
//! 明确的段落断点，长块才会在行间翻页；后者容易被当成"一段不能拆的字"。

use docx_rs::{
    LineSpacing, LineSpacingType, Paragraph, Run, Shading, Table, TableBorders, TableCell,
    TableCellBorder, TableCellBorderPosition, TableCellBorders, TableCellMargins, TableRow,
    WidthType,
};

use crate::theme::Theme;

use super::half_points;
use super::inline::code_fonts;
use crate::emit::highlight;

/// `content` 是版心宽度（twips）：代码块占满一行。
pub(super) fn block(
    theme: &Theme,
    content: i32,
    lang: Option<&str>,
    text: &str,
    spans: Option<&[Vec<crate::api::CodeSpan>]>,
) -> Table {
    let border = |position: TableCellBorderPosition| {
        TableCellBorder::new(position)
            .size(4)
            .color(theme.stroke.hex())
    };
    let borders = TableCellBorders::with_empty()
        .set(border(TableCellBorderPosition::Top))
        .set(border(TableCellBorderPosition::Bottom))
        .set(border(TableCellBorderPosition::Left))
        .set(border(TableCellBorderPosition::Right));
    let mut cell = TableCell::new()
        .shading(Shading::new().fill(theme.inset.hex()))
        .set_borders(borders);
    if let Some(lang) = lang {
        cell = cell.add_paragraph(
            Paragraph::new()
                .line_spacing(
                    LineSpacing::new()
                        .line(240)
                        .line_rule(LineSpacingType::Auto)
                        .before(0)
                        .after(80),
                )
                .add_run(
                    Run::new()
                        .add_text(lang.to_ascii_lowercase())
                        .fonts(code_fonts())
                        .size(half_points(theme.code_pt * 0.82))
                        .color(theme.muted.hex()),
                ),
        );
    }

    let fallback = if highlight::has_color(spans) {
        None
    } else {
        let (added, removed) = highlight::diff_colors(theme);
        highlight::diff_lines(lang, text, added, removed)
    };
    let rows = fallback.unwrap_or_else(|| highlight::lines(spans, text));
    for line in &rows {
        cell = cell.add_paragraph(code_line(line, theme));
    }

    Table::new(vec![TableRow::new(vec![cell])])
        .width(content as usize, WidthType::Dxa)
        .set_grid(vec![content as usize])
        .set_borders(TableBorders::with_empty())
        .margins(
            TableCellMargins::new()
                .margin_left(200, WidthType::Dxa)
                .margin_right(200, WidthType::Dxa)
                .margin_top(140, WidthType::Dxa)
                .margin_bottom(140, WidthType::Dxa),
        )
}

/// 一行一个段落：空行放一个空格，行高才不会塌掉。
fn code_line(spans: &[crate::api::CodeSpan], theme: &Theme) -> Paragraph {
    let mut paragraph = Paragraph::new().line_spacing(
        LineSpacing::new()
            .line(324)
            .line_rule(LineSpacingType::Auto)
            .before(0)
            .after(0),
    );
    if spans.is_empty() {
        return paragraph.add_run(Run::new().add_text(" "));
    }
    for span in spans {
        // OOXML 的 w:color 要 6 位十六进制（不带 #），theme.ink.hex() 本身没有 #。
        let color = highlight::color(span.color.as_deref())
            .map(|value| value.trim_start_matches('#').to_ascii_uppercase())
            .unwrap_or_else(|| theme.ink.hex());
        paragraph = paragraph.add_run(
            Run::new()
                .add_text(&span.text)
                .fonts(code_fonts())
                .size(half_points(theme.code_pt))
                .color(color),
        );
    }
    paragraph
}

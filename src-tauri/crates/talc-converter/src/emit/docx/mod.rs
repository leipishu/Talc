//! DOCX 后端。
//!
//! 目标不是"能打开"，而是"和预览看起来是同一篇"：标题进 Word 的大纲与目录、
//! callout 是有底色和色条的框、表格对齐与表头底色都在、代码块缩进不丢、
//! 公式是 Word 原生可编辑的 OMML。
//!
//! docx-rs 的构建器是消费式的（`self` by value），所以这里先把子元素收进
//! `Vec<DocumentChild>`，最后一次折叠成文档——比一路 `mem::replace` 好读。

mod blocks;
mod callout;
mod code;
mod container;
mod inline;
mod media;
mod omml;
mod patch;
pub(super) mod symbols;
mod table;
mod tex;

use docx_rs::{
    AlignmentType, DocumentChild, Docx, FieldCharType, Footer, InstrPAGE, InstrText, LineSpacing,
    LineSpacingType, PageMargin, Paragraph, Run, RunFonts, Style, StyleType, TableOfContents,
};

use crate::api::{ExportRequest, ExportWarning};
use crate::assets::Store;
use crate::ir::Document;
use crate::theme::Theme;

use blocks::Emit;

/// 1 毫米 = 56.69 twips；1 磅 = 20 twips。
const TWIPS_PER_MM: f32 = 56.692_9;

pub fn render(
    doc: &Document,
    req: &ExportRequest,
    theme: &Theme,
    warnings: &mut Vec<ExportWarning>,
) -> Result<Vec<u8>, String> {
    let (width, height) = page_size(req);
    let margin = (req.options.margin_mm * TWIPS_PER_MM).round() as i32;
    let content = width - margin * 2;
    let content_h = height - margin * 2;

    let mut emit = Emit::new(req, *theme, content, content_h, warnings);
    // 脚注定义先收进表：引用处要能拿到正文
    emit.collect_footnotes(&doc.blocks);

    if let Some(title) = &doc.title {
        emit.push(DocumentChild::Paragraph(Box::new(title_paragraph(
            title, theme,
        ))));
    }
    if req.options.toc {
        emit.push(DocumentChild::TableOfContents(Box::new(
            TableOfContents::new()
                .heading_styles_range(1, 3)
                .alias("目录"),
        )));
        emit.warnings.push(ExportWarning {
            code: "toc_field".into(),
            detail: "Word 的目录是域，打开后需在「引用」里更新一次".into(),
        });
    }

    emit.blocks(&doc.blocks);

    let mut docx = Docx::new()
        .page_size(width as u32, height as u32)
        .page_margin(
            PageMargin::new()
                .top(margin)
                .bottom(margin)
                .left(margin)
                .right(margin),
        )
        .default_fonts(body_fonts())
        .default_size(half_points(theme.body_pt))
        .default_line_spacing(line_spacing(theme));

    for style in heading_styles(theme) {
        docx = docx.add_style(style);
    }
    if req.options.page_numbers {
        docx = docx.footer(page_footer(theme));
    }

    let (children, math) = emit.into_parts();
    for child in children {
        docx = match child {
            DocumentChild::Paragraph(paragraph) => docx.add_paragraph(*paragraph),
            DocumentChild::Table(table) => docx.add_table(*table),
            DocumentChild::TableOfContents(toc) => docx.add_table_of_contents(*toc),
            _ => docx,
        };
    }

    let mut cursor = std::io::Cursor::new(Vec::new());
    docx.build()
        .pack(&mut cursor)
        .map_err(|error| error.to_string())?;
    patch::rewrite(cursor.into_inner(), &math, warnings)
}

/// 页脚居中的页码。用 PAGE 域而不是静态数字：Word 打开后翻页会自己更新。
fn page_footer(theme: &Theme) -> Footer {
    let paragraph = Paragraph::new()
        .align(AlignmentType::Center)
        .add_run(Run::new().add_field_char(FieldCharType::Begin, false))
        .add_run(Run::new().add_instr_text(InstrText::PAGE(InstrPAGE::new())))
        .add_run(Run::new().add_field_char(FieldCharType::End, false))
        .size(half_points(theme.body_pt * 0.85))
        .color(theme.muted.hex());
    Footer::new().add_paragraph(paragraph)
}

fn page_size(req: &ExportRequest) -> (i32, i32) {
    match req.options.paper {
        crate::api::Paper::A4 => (11906, 16838),
        crate::api::Paper::Letter => (12240, 15840),
    }
}

pub(super) fn half_points(points: f32) -> usize {
    (points * 2.0).round().max(2.0) as usize
}

fn body_fonts() -> RunFonts {
    RunFonts::new()
        .ascii("Georgia")
        .hi_ansi("Georgia")
        .east_asia("Microsoft YaHei")
}

pub(super) fn line_spacing(theme: &Theme) -> LineSpacing {
    // OOXML 的 `line` 以 240 为单倍行距
    let line = (240.0 * theme.line_height).round() as i32;
    LineSpacing::new()
        .line(line)
        .line_rule(LineSpacingType::Auto)
        .before(80)
        .after(80)
}

fn title_paragraph(title: &str, theme: &Theme) -> Paragraph {
    Paragraph::new()
        .align(AlignmentType::Left)
        .line_spacing(line_spacing(theme))
        .add_run(
            Run::new()
                .add_text(title)
                .size(half_points(theme.heading_pt(1)))
                .bold()
                .color(theme.ink_strong.hex()),
        )
}

/// 六个标题样式。名字用 Word 内置的 `heading 1..6`：目录域与导航窗格按名字认，
/// 换个名字 Word 就当它是普通段落。
fn heading_styles(theme: &Theme) -> Vec<Style> {
    (1..=6)
        .map(|level| {
            Style::new(format!("Heading{level}"), StyleType::Paragraph)
                .name(format!("heading {level}"))
                .based_on("Normal")
                .next("Normal")
                .ui_priority(9 - level)
                .size(half_points(theme.heading_pt(level as u8)))
                .bold()
                .color(theme.ink_strong.hex())
                .outline_lvl(level - 1)
                .line_spacing(line_spacing(theme))
        })
        .collect()
}

/// 一段居中的说明文字（图注、告警）。
pub(super) fn caption(text: &str, theme: &Theme) -> Paragraph {
    Paragraph::new().align(AlignmentType::Center).add_run(
        Run::new()
            .add_text(text)
            .size(half_points(theme.body_pt * 0.9))
            .color(theme.muted.hex()),
    )
}

pub(super) fn store_for(req: &ExportRequest) -> Store {
    Store::new(
        std::path::Path::new(&req.path),
        req.root.as_deref().map(std::path::Path::new),
        &req.assets,
    )
}

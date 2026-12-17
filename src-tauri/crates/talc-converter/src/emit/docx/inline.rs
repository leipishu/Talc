//! 行内元素 → docx 的 run。粗体、斜体、行内代码、链接、行内公式都在这里。

use docx_rs::{BreakType, Paragraph, Run, RunFonts, Shading, VertAlignType};

use crate::ir::Inline;
use crate::theme::{Rgb, Theme};

use super::blocks::Emit;
use super::{half_points, media};

/// 行内样式。粗体/斜体这类是"开"而不是"设"，嵌套时靠 clone + 置位。
#[derive(Clone, Default)]
pub(super) struct TextStyle {
    pub bold: bool,
    pub italic: bool,
    pub strike: bool,
    pub underline: bool,
    pub mark: bool,
    /// `Some(true)` 上标、`Some(false)` 下标；`None` 是基线
    pub script: Option<bool>,
    pub code: bool,
    pub color: Option<Rgb>,
    pub size_pt: Option<f32>,
}

pub(super) enum InlineChild {
    Run(Run),
    Link { href: String, run: Run },
}

pub(super) fn children(emit: &mut Emit, inlines: &[Inline], style: &TextStyle) -> Vec<InlineChild> {
    let mut out = Vec::new();
    for inline in inlines {
        match inline {
            Inline::Text(text) => out.push(InlineChild::Run(run(emit, text, style))),
            Inline::Code(code) => {
                let mut next = style.clone();
                next.code = true;
                out.push(InlineChild::Run(run(emit, code, &next)));
            }
            Inline::Strong(inner) => {
                let mut next = style.clone();
                next.bold = true;
                out.extend(children(emit, inner, &next));
            }
            Inline::Emph(inner) => {
                let mut next = style.clone();
                next.italic = true;
                out.extend(children(emit, inner, &next));
            }
            Inline::Strike(inner) => {
                let mut next = style.clone();
                next.strike = true;
                out.extend(children(emit, inner, &next));
            }
            Inline::Underline(inner) => {
                let mut next = style.clone();
                next.underline = true;
                out.extend(children(emit, inner, &next));
            }
            Inline::Mark(inner) => {
                let mut next = style.clone();
                next.mark = true;
                out.extend(children(emit, inner, &next));
            }
            Inline::Sub(inner) => {
                let mut next = style.clone();
                next.script = Some(false);
                out.extend(children(emit, inner, &next));
            }
            Inline::Sup(inner) => {
                let mut next = style.clone();
                next.script = Some(true);
                out.extend(children(emit, inner, &next));
            }
            Inline::Link { href, children } => {
                let mut next = style.clone();
                next.color = Some(emit.theme.link);
                // 链接里再套粗体斜体的极少，统一按纯文本处理，省一层结构
                let text = crate::ir::flatten(children);
                let run = run(emit, &text, &next);
                if is_external(href) {
                    out.push(InlineChild::Link {
                        href: href.clone(),
                        run,
                    });
                } else {
                    out.push(InlineChild::Run(run));
                }
            }
            Inline::Math(tex) => {
                let marker = emit.placeholder(tex, false);
                out.push(InlineChild::Run(run(emit, &marker, style)));
            }
            Inline::FootnoteRef(label) => {
                out.push(InlineChild::Run(footnote_run(emit, label, style)));
            }
            Inline::SoftBreak => out.push(InlineChild::Run(Run::new().add_text(" "))),
            Inline::HardBreak => out.push(InlineChild::Run(
                Run::new().add_break(BreakType::TextWrapping),
            )),
            Inline::Image(image) => match media::load(&emit.store, &image.src) {
                Ok(loaded) => {
                    let (w, h) = emit.fit_image(loaded.px);
                    let pic = docx_rs::Pic::new_with_dimensions(
                        loaded.png.clone(),
                        loaded.px.0,
                        loaded.px.1,
                    )
                    .size(w, h);
                    out.push(InlineChild::Run(Run::new().add_image(pic)));
                }
                Err(()) => out.push(InlineChild::Run(run(
                    emit,
                    &format!("[图片：{}]", image.alt),
                    style,
                ))),
            },
        }
    }
    out
}

fn run(emit: &Emit, text: &str, style: &TextStyle) -> Run {
    // 字号只在显式要求时写：正文交给文档默认值，标题交给 Heading 样式，
    // 每条 run 都钉死字号会把样式的字号压掉。
    let mut run = Run::new()
        .add_text(text)
        .color(style.color.unwrap_or(emit.theme.ink).hex());
    if let Some(size) = style.size_pt {
        run = run.size(half_points(size));
    }
    if style.code {
        // 行内代码走强调色文字 + 强调色淡底，与应用和 HTML 导出保持一致
        run = run
            .fonts(code_fonts())
            .size(half_points(emit.theme.code_pt))
            .color(emit.theme.accent.hex())
            .shading(
                Shading::new().fill(
                    emit.theme
                        .paper
                        .mix(emit.theme.accent, 0.12)
                        .hex(),
                ),
            );
    }
    if style.bold {
        run = run.bold();
    }
    if style.italic {
        run = run.italic();
    }
    if style.strike {
        run = run.strike();
    }
    if style.underline {
        run = run.underline("single");
    }
    if style.mark {
        run = run.highlight("yellow");
    }
    if let Some(sup) = style.script {
        run.run_property = run.run_property.vert_align(if sup {
            VertAlignType::SuperScript
        } else {
            VertAlignType::SubScript
        });
    }
    run
}

pub(super) fn code_fonts() -> RunFonts {
    RunFonts::new()
        .ascii("Consolas")
        .hi_ansi("Consolas")
        .east_asia("Sarasa Mono SC")
}

fn is_external(href: &str) -> bool {
    let lower = href.to_ascii_lowercase();
    lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:")
}

pub(super) fn runs_of(paragraph: &Paragraph) -> Vec<Run> {
    paragraph
        .children()
        .iter()
        .filter_map(|child| match child {
            docx_rs::ParagraphChild::Run(run) => Some((**run).clone()),
            _ => None,
        })
        .collect()
}

/// 列表项用的行距：段前段后都归零，条目之间才不会散成一堆。
pub(super) fn tight_spacing(theme: &Theme) -> docx_rs::LineSpacing {
    docx_rs::LineSpacing::new()
        .line((240.0 * theme.line_height).round() as i32)
        .line_rule(docx_rs::LineSpacingType::Auto)
        .before(0)
        .after(0)
}

/// 脚注引用：Word 的原生脚注（`w:footnoteReference`），不是上标文字。
///
/// 以前这里输出 `[1]` 三个字符，导出的文档里既不能跳转、也没有页脚注释。
/// 内容取自 `emit.footnotes`——定义在文末，渲染到引用时已经把表填好了。
fn footnote_run(emit: &mut Emit, label: &str, style: &TextStyle) -> Run {
    let mut footnote = docx_rs::Footnote::new();
    let blocks = emit.footnotes.get(label).cloned().unwrap_or_default();

    let mut paragraph = docx_rs::Paragraph::new();
    if blocks.is_empty() {
        paragraph = paragraph.add_run(Run::new().add_text(label));
    }
    // 定义里的段落逐条塞进脚注：Word 的脚注可以有多个段落
    let mut first = true;
    for block in &blocks {
        if let crate::ir::Block::Para(inlines) = block {
            if !first {
                footnote = footnote.add_content(paragraph);
                paragraph = docx_rs::Paragraph::new();
            }
            first = false;
            for child in children(emit, inlines, style) {
                // 脚注里没有超链接对象，链接只保留文字（`和 链接。` 的"链接"）
                match child {
                    InlineChild::Run(run) => paragraph = paragraph.add_run(run),
                    InlineChild::Link { run, .. } => paragraph = paragraph.add_run(run),
                }
            }
        }
    }
    footnote = footnote.add_content(paragraph);
    // 编号必须是上标：样式表里没有 `FootnoteReference` 时 Word 会把编号排成
    // 普通字号，看起来就是正文里的一个数字。直接写在 run 上最稳。
    let mut run = Run::new().add_footnote_reference(footnote);
    run.run_property = run
        .run_property
        .vert_align(docx_rs::VertAlignType::SuperScript);
    run
}

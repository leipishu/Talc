//! 行内元素 → docx 的 run。粗体、斜体、行内代码、链接、行内公式都在这里。

use docx_rs::{BreakType, Paragraph, Run, RunFonts, VertAlignType};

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
                out.push(InlineChild::Run(run(emit, &format!("[{label}]"), style)));
            }
            Inline::SoftBreak => out.push(InlineChild::Run(Run::new().add_text(" "))),
            Inline::HardBreak => out.push(InlineChild::Run(
                Run::new().add_break(BreakType::TextWrapping),
            )),
            Inline::Image(image) => match media::load(&emit.store, &image.src) {
                Ok(loaded) => {
                    let pic = docx_rs::Pic::new_with_dimensions(
                        loaded.png.clone(),
                        loaded.px.0,
                        loaded.px.1,
                    );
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
        run = run
            .fonts(code_fonts())
            .size(half_points(emit.theme.code_pt))
            .color(emit.theme.ink_strong.hex());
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

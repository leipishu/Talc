//! 行内节点：强调、链接、图片、公式、脚注引用、双链。
//!
//! 与块级解析共用同一个游标：遇到任何 `End` 就返回，由调用方消费那个结束事件。

use pulldown_cmark::{Event, Tag};

use crate::api::RenderedAsset;
use crate::ir::{Image, Inline};

use super::{wikilink, Cursor};

pub(super) fn inlines(cur: &mut Cursor) -> Vec<Inline> {
    let mut out = Vec::new();
    while let Some(event) = cur.peek() {
        match event {
            Event::End(_) => break,
            Event::Text(text) => {
                let text = text.to_string();
                cur.bump();
                out.extend(wikilink::split(&text));
            }
            Event::Code(code) => {
                let code = code.to_string();
                cur.bump();
                out.push(Inline::Code(code));
            }
            Event::InlineMath(tex) => {
                let tex = tex.to_string();
                cur.bump();
                out.push(Inline::Math(tex));
            }
            Event::DisplayMath(tex) => {
                let tex = tex.to_string();
                cur.bump();
                out.push(Inline::Math(tex));
            }
            Event::SoftBreak => {
                cur.bump();
                out.push(Inline::SoftBreak);
            }
            Event::HardBreak => {
                cur.bump();
                out.push(Inline::HardBreak);
            }
            Event::TaskListMarker(checked) => {
                let checked = *checked;
                cur.bump();
                out.push(Inline::Text(if checked { "☑ " } else { "☐ " }.into()));
            }
            Event::FootnoteReference(label) => {
                let label = label.to_string();
                cur.bump();
                out.push(Inline::FootnoteRef(label));
            }
            Event::Html(raw) | Event::InlineHtml(raw) => {
                // 预览里原始 HTML 一律按文本显示（ADR-0002），导出保持同一口径
                let raw = raw.to_string();
                cur.bump();
                out.push(Inline::Text(raw));
            }
            Event::Start(tag) => {
                let tag = tag.clone();
                match tag {
                    Tag::Emphasis => {
                        cur.bump();
                        let inner = inlines(cur);
                        cur.bump();
                        out.push(Inline::Emph(inner));
                    }
                    Tag::Strong => {
                        cur.bump();
                        let inner = inlines(cur);
                        cur.bump();
                        out.push(Inline::Strong(inner));
                    }
                    Tag::Strikethrough => {
                        cur.bump();
                        let inner = inlines(cur);
                        cur.bump();
                        out.push(Inline::Strike(inner));
                    }
                    Tag::Link { dest_url, .. } => {
                        cur.bump();
                        let inner = inlines(cur);
                        cur.bump();
                        out.push(Inline::Link {
                            href: dest_url.to_string(),
                            children: inner,
                        });
                    }
                    Tag::Image {
                        dest_url, title, ..
                    } => {
                        cur.bump();
                        let alt = crate::ir::flatten(&inlines(cur));
                        cur.bump();
                        out.push(Inline::Image(Image {
                            src: dest_url.to_string(),
                            alt,
                            title: if title.is_empty() {
                                None
                            } else {
                                Some(title.to_string())
                            },
                        }));
                    }
                    // 块级容器：停下但不消费。否则一个"条目里的文字"会把
                    // 后面的嵌套列表整块吞掉——行内循环以为那只是些文本事件。
                    Tag::List(_)
                    | Tag::Item
                    | Tag::Paragraph
                    | Tag::Heading { .. }
                    | Tag::CodeBlock(_)
                    | Tag::Table(_)
                    | Tag::TableHead
                    | Tag::TableRow
                    | Tag::TableCell
                    | Tag::BlockQuote(_)
                    | Tag::FootnoteDefinition(_)
                    | Tag::HtmlBlock
                    | Tag::DefinitionList
                    | Tag::DefinitionListTitle
                    | Tag::DefinitionListDefinition => break,
                    _ => {
                        cur.bump();
                    }
                }
            }
            _ => {
                cur.bump();
            }
        }
    }
    out
}

/// 供 emit 阶段用：按内容找前端预渲染产物。
#[allow(dead_code)] // DOCX / PDF 后端按内容取预渲染产物时用
pub fn asset_of<'a>(
    assets: &'a [RenderedAsset],
    kind: &str,
    source: &str,
) -> Option<&'a RenderedAsset> {
    let needle = source.trim();
    assets
        .iter()
        .find(|item| item.kind == kind && item.source.trim() == needle)
}

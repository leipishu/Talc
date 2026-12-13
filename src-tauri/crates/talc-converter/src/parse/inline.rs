//! 行内节点：强调、链接、图片、公式、脚注引用、双链、行内 HTML。
//!
//! 与块级解析共用同一个游标：遇到任何 `End` 就返回，由调用方消费那个结束事件。

use pulldown_cmark::{Event, Tag};

use crate::ir::{Image, Inline};

use super::{emoji, html, mention, wikilink, Cursor};

pub(super) fn inlines(cur: &mut Cursor) -> Vec<Inline> {
    inlines_until(cur, None, 0, false)
}

/// 收集行内内容。`stop` 是行内 HTML 的结束标签名：遇到它就把游标停在标签前，
/// 由调用方消费——`<b>a <i>b</i></c>` 这种嵌套才不会各层互相抢标签。
fn inlines_until(cur: &mut Cursor, stop: Option<&str>, depth: usize, in_link: bool) -> Vec<Inline> {
    let mut out = Vec::new();
    // 防御畸形输入：嵌套过深直接停手
    if depth > 32 {
        return out;
    }

    while let Some(event) = cur.peek() {
        match event {
            Event::End(_) => break,
            Event::Text(text) => {
                let text = text.to_string();
                cur.bump();
                // 双链先拆，再把 `:rocket:` 换成字符——两者互不影响，
                // 但顺序反了会让 `[[a:b]]` 里的冒号先被当成 shortcode
                for item in wikilink::split(&text) {
                    match item {
                        // 提及只在普通文字里认：链接文字里再套一层链接是无效结构
                        Inline::Text(value) => {
                            let replaced = emoji::replace(&value);
                            if in_link {
                                out.push(Inline::Text(replaced));
                            } else {
                                out.extend(mention::split(&replaced));
                            }
                        }
                        other => out.push(other),
                    }
                }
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
                let raw = raw.to_string();
                if handle_html(cur, &raw, stop, depth, in_link, &mut out) {
                    continue;
                }
                break;
            }
            Event::Start(tag) => {
                let tag = tag.clone();
                match tag {
                    Tag::Emphasis => {
                        cur.bump();
                        let inner = inlines_until(cur, stop, depth, in_link);
                        cur.bump();
                        out.push(Inline::Emph(inner));
                    }
                    Tag::Strong => {
                        cur.bump();
                        let inner = inlines_until(cur, stop, depth, in_link);
                        cur.bump();
                        out.push(Inline::Strong(inner));
                    }
                    Tag::Strikethrough => {
                        cur.bump();
                        let inner = inlines_until(cur, stop, depth, in_link);
                        cur.bump();
                        out.push(Inline::Strike(inner));
                    }
                    Tag::Link { dest_url, .. } => {
                        cur.bump();
                        let inner = inlines_until(cur, stop, depth, true);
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
                        let alt = crate::ir::flatten(&inlines_until(cur, stop, depth, in_link));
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

/// 行内 HTML。返回 `true` 表示已处理、继续循环；`false` 表示遇到调用方的
/// 结束标签，行内循环应当停下（游标不消费它）。
fn handle_html(
    cur: &mut Cursor,
    raw: &str,
    stop: Option<&str>,
    depth: usize,
    in_link: bool,
    out: &mut Vec<Inline>,
) -> bool {
    if html::is_comment(raw) {
        cur.bump();
        return true;
    }
    // 脚本 / 样式这类整段丢掉：预览不执行，导出也不该把它带进产物
    if html::is_dangerous(raw) {
        cur.bump();
        return true;
    }
    let Some(tag) = html::tag(raw) else {
        cur.bump();
        return true;
    };

    if tag.closing {
        // 是调用方等的那个结束标签：停在这里，由调用方消费
        if stop.is_some_and(|name| name == tag.name) {
            return false;
        }
        // 多余的结束标签（没配对的 `</b>`）只丢标签
        cur.bump();
        return true;
    }

    match tag.name.as_str() {
        "br" => {
            cur.bump();
            out.push(Inline::HardBreak);
            return true;
        }
        "img" => {
            cur.bump();
            if let Some(image) = html::image(raw) {
                out.push(image);
            }
            return true;
        }
        "hr" => {
            cur.bump();
            out.push(Inline::HardBreak);
            return true;
        }
        _ => {}
    }

    if tag.self_closing {
        cur.bump();
        return true;
    }

    // 认识的排版标签：递归收集内容，再按标签包一层
    let known = matches!(
        tag.name.as_str(),
        "b" | "strong"
            | "i"
            | "em"
            | "s"
            | "del"
            | "strike"
            | "u"
            | "mark"
            | "sub"
            | "sup"
            | "kbd"
            | "code"
            | "a"
    );
    if !known {
        // 未知标签只丢标签，内容照常解析
        cur.bump();
        return true;
    }

    cur.bump();
    let inner = inlines_until(cur, Some(&tag.name), depth + 1, in_link);
    // 消费配对的结束标签（没有就当作到段落末尾）
    if let Some(Event::Html(close)) | Some(Event::InlineHtml(close)) = cur.peek() {
        let closing =
            html::tag(close).is_some_and(|parsed| parsed.closing && parsed.name == tag.name);
        if closing {
            cur.bump();
        }
    }
    if let Some(inline) = html::wrap(&tag.name, raw, inner) {
        out.push(inline);
    }
    true
}

//! 行内标签：`#a`、`#项目/设计`；`# 标题`、`#123`、`abc#def` 都不算。

use super::links::{inline_code_spans, inside, md_links, wiki_spans};

/// `#` 前面的字符能不能当标签的起点。
///
/// 中文里 `标签：#想法` 很常见，所以全角标点也必须算边界；但字母数字后面
/// 紧跟的 `#`（`abc#def`）不算——那是锚点或代码里的写法。
fn tag_boundary(prev: Option<char>) -> bool {
    match prev {
        None => true,
        Some(c) => {
            c.is_whitespace()
                || matches!(
                    c,
                    '(' | '['
                        | '{'
                        | '>'
                        | '|'
                        | '"'
                        | '\''
                        | ','
                        | ';'
                        | ':'
                        | '-'
                        | '+'
                        | '='
                        | '，'
                        | '。'
                        | '：'
                        | '；'
                        | '、'
                        | '！'
                        | '？'
                        | '（'
                        | '【'
                        | '《'
                        | '「'
                        | '·'
                )
        }
    }
}

fn tag_char(c: char) -> bool {
    c.is_alphanumeric() || c == '_' || c == '-' || c == '/'
}

/// 行内标签：`#a`、`#项目/设计`。`# 标题`、`#123`、`abc#def` 都不算。
pub(super) fn collect_tags(line: &str, out: &mut Vec<String>) {
    let code = inline_code_spans(line);
    let links = md_links(line);
    let mut link_spans: Vec<(usize, usize)> = links.iter().map(|l| (l.text_start, l.end)).collect();
    link_spans.extend(wiki_spans(line));

    let mut prev: Option<char> = None;
    for (at, ch) in line.char_indices() {
        if ch != '#' {
            prev = Some(ch);
            continue;
        }
        if !tag_boundary(prev) || inside(&code, at) || inside(&link_spans, at) {
            prev = Some(ch);
            continue;
        }

        let rest = &line[at + 1..];
        let mut end = 0;
        for c in rest.chars() {
            if !tag_char(c) {
                break;
            }
            end += c.len_utf8();
        }
        let raw = rest[..end].trim_end_matches(['/', '-']);
        if !raw.is_empty() && !raw.chars().all(|c| c.is_ascii_digit()) {
            out.push(raw.to_string());
        }
        prev = Some(ch);
    }
}

pub(super) fn push_unique(list: &mut Vec<String>, value: &str) {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return;
    }
    if list.iter().any(|item| item.eq_ignore_ascii_case(trimmed)) {
        return;
    }
    list.push(trimmed.to_string());
}

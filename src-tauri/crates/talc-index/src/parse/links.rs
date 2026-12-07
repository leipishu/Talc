//! 链接解析：`[[双链]]` 与 `[文字](路径)`，跳过代码里的假链接。

use crate::model::{LinkKind, LinkRef};

use super::{is_markdown, strip_ext};

/// 行内代码的字节区间。里面的内容既不建链也不打标签。
pub(super) fn inline_code_spans(line: &str) -> Vec<(usize, usize)> {
    let bytes = line.as_bytes();
    let mut out = Vec::new();
    let mut index = 0;

    while index < bytes.len() {
        if bytes[index] != b'`' {
            index += 1;
            continue;
        }
        let run = bytes[index..].iter().take_while(|b| **b == b'`').count();
        let mut cursor = index + run;
        let mut closed = None;
        while cursor < bytes.len() {
            if bytes[cursor] == b'`' {
                let next = bytes[cursor..].iter().take_while(|b| **b == b'`').count();
                if next == run {
                    closed = Some(cursor + next);
                    break;
                }
                cursor += next;
            } else {
                cursor += 1;
            }
        }
        match closed {
            Some(end) => {
                out.push((index, end));
                index = end;
            }
            None => index += run,
        }
    }

    out
}

pub(super) fn inside(spans: &[(usize, usize)], at: usize) -> bool {
    spans.iter().any(|(start, end)| at >= *start && at < *end)
}

pub(super) struct MdLink {
    /// `[` 的位置
    pub(super) text_start: usize,
    /// `)` 之后的位置
    pub(super) end: usize,
    target_start: usize,
    target_end: usize,
    image: bool,
}

/// `[文字](目标 "标题")` / `![说明](图.png)`。返回目标文本在行内的字节区间。
pub(super) fn md_links(line: &str) -> Vec<MdLink> {
    let bytes = line.as_bytes();
    let mut out = Vec::new();
    let mut cursor = 0;

    while let Some(rel) = line[cursor..].find("](") {
        let close_bracket = cursor + rel;
        let open_paren = close_bracket + 2;
        let Some(close_rel) = line[open_paren..].find(')') else {
            break;
        };
        let close_paren = open_paren + close_rel;
        let raw = &line[open_paren..close_paren];

        let lead = raw.len() - raw.trim_start().len();
        let mut target_start = open_paren + lead;
        let mut target_end = open_paren + raw.trim_end().len();
        // `(目标 "标题")`：标题不属于目标
        if let Some(space) = line[target_start..target_end].find(char::is_whitespace) {
            target_end = target_start + space;
        }
        // `<目标>` 是允许带空格的写法
        if line[target_start..target_end].starts_with('<')
            && line[target_start..target_end].ends_with('>')
        {
            target_start += 1;
            target_end -= 1;
        }

        let text_start = line[..close_bracket].rfind('[').unwrap_or(close_bracket);
        out.push(MdLink {
            text_start,
            end: close_paren + 1,
            target_start,
            target_end,
            image: text_start > 0 && bytes[text_start - 1] == b'!',
        });
        cursor = close_paren + 1;
    }

    out
}

fn note_target(raw: &str) -> bool {
    let path = raw.split('#').next().unwrap_or(raw).trim();
    if path.is_empty() || path.contains("://") || path.starts_with("mailto:") {
        return false;
    }
    is_markdown(path)
}

/// `[[笔记#标题|别名]]`。`at` 是 `[[` 之后第一个字节在整篇文档里的偏移。
fn wiki_link(inner: &str, at: usize, line: usize, embed: bool) -> Option<LinkRef> {
    let (body, alias) = match inner.split_once('|') {
        Some((body, alias)) => (body, Some(alias.trim().to_string())),
        None => (inner, None),
    };
    let (target_raw, sub) = match body.split_once('#') {
        Some((target, sub)) => (target, Some(sub.trim().to_string())),
        None => (body, None),
    };

    let lead = target_raw.len() - target_raw.trim_start().len();
    let target = target_raw.trim();
    // `[[]]` 与 `[[|别名]]` 都不是链接
    if target.is_empty() && sub.as_deref().unwrap_or("").is_empty() {
        return None;
    }

    let start = at + lead;
    Some(LinkRef {
        target: target.to_string(),
        sub: sub.filter(|value| !value.is_empty()),
        alias: alias.filter(|value| !value.is_empty()),
        kind: LinkKind::Wiki,
        embed,
        line,
        start,
        end: start + target.len(),
        resolved: None,
    })
}

pub(super) fn collect_links(line: &str, start: usize, number: usize, out: &mut Vec<LinkRef>) {
    let code = inline_code_spans(line);
    let bytes = line.as_bytes();

    let mut cursor = 0;
    while let Some(rel) = line[cursor..].find("[[") {
        let at = cursor + rel;
        if inside(&code, at) {
            cursor = at + 2;
            continue;
        }
        let Some(close_rel) = line[at + 2..].find("]]") else {
            break;
        };
        let close = at + 2 + close_rel;
        let embed = at > 0 && bytes[at - 1] == b'!';
        if let Some(link) = wiki_link(&line[at + 2..close], start + at + 2, number, embed) {
            out.push(link);
        }
        cursor = close + 2;
    }

    for link in md_links(line) {
        if inside(&code, link.text_start) {
            continue;
        }
        let target = &line[link.target_start..link.target_end];
        if !note_target(target) {
            continue;
        }
        let (path, sub) = match target.split_once('#') {
            Some((path, sub)) => (path, Some(sub.trim().to_string())),
            None => (target, None),
        };
        out.push(LinkRef {
            target: strip_ext(path).to_string(),
            sub: sub.filter(|value| !value.is_empty()),
            alias: None,
            kind: LinkKind::Markdown,
            embed: link.image,
            line: number,
            start: start + link.target_start,
            end: start + link.target_start + path.len(),
            resolved: None,
        });
    }
}

/// 双链在行内的字节区间。标签扫描要跳过它们：`[[笔记#小节]]` 里的 `#小节`
/// 是标题锚点，不是标签。
pub(super) fn wiki_spans(line: &str) -> Vec<(usize, usize)> {
    let mut out = Vec::new();
    let mut cursor = 0;
    while let Some(rel) = line[cursor..].find("[[") {
        let at = cursor + rel;
        let Some(close_rel) = line[at + 2..].find("]]") else {
            break;
        };
        let end = at + 2 + close_rel + 2;
        out.push((at, end));
        cursor = end;
    }
    out
}

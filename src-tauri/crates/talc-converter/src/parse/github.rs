//! GitHub 语法：`@[gh-user]xxx` / `#[gh-issue ; proj="…"]xxx` / `#[gh-pr ; proj="…"]xxx`。
//!
//! 与前端 `src/ext/github.ts` 同一套口径：标记必须写全，正文里的 `@邮箱`
//! 与 `#123` 一律保持普通文字；导出产物里三种都变成真链接。

use crate::ir::Inline;

/// 把一段文字拆成「普通文字 + GitHub 链接」。
pub fn split(text: &str) -> Vec<Inline> {
    if !text.contains('[') {
        return vec![Inline::Text(text.to_string())];
    }

    let mut out = Vec::new();
    let mut plain = String::new();
    let bytes = text.as_bytes();
    let mut at = 0;

    while at < bytes.len() {
        let Some((_end, label_at)) = marker_end(text, at) else {
            let ch = text[at..].chars().next().unwrap_or(' ');
            plain.push(ch);
            at += ch.len_utf8();
            continue;
        };
        let Some(value_end) = read_value(text, label_at) else {
            let ch = text[at..].chars().next().unwrap_or(' ');
            plain.push(ch);
            at += ch.len_utf8();
            continue;
        };
        let marker = &text[at..label_at];
        let value = &text[label_at..value_end];
        let Some((href, label)) = build_link(marker, value) else {
            let ch = text[at..].chars().next().unwrap_or(' ');
            plain.push(ch);
            at += ch.len_utf8();
            continue;
        };

        if !plain.is_empty() {
            out.push(Inline::Text(std::mem::take(&mut plain)));
        }
        out.push(Inline::Link {
            href,
            children: vec![Inline::Text(label)],
        });
        at = value_end;
    }

    if !plain.is_empty() {
        out.push(Inline::Text(plain));
    }
    out
}

/// 找到 `@[gh-user]` 或 `#[gh-… ; proj="…"]` 的结束位置与标签起点。
fn marker_end(text: &str, at: usize) -> Option<(usize, usize)> {
    let rest = &text[at..];
    if !rest.starts_with("@[") && !rest.starts_with("#[") {
        return None;
    }
    let close = rest.find(']')?;
    let marker = &rest[..=close];
    if rest.starts_with("@[") {
        return if marker == "@[gh-user]" {
            Some((at + close + 1, at + close + 1))
        } else {
            None
        };
    }
    let is_issue = marker.starts_with("#[gh-issue") && marker.contains("proj=\"");
    let is_pr = marker.starts_with("#[gh-pr") && marker.contains("proj=\"");
    if is_issue || is_pr {
        Some((at + close + 1, at + close + 1))
    } else {
        None
    }
}

/// 标签是字母数字与连字符/下划线，遇到别的字符就停。
fn read_value(text: &str, at: usize) -> Option<usize> {
    let tail = &text[at..];
    let count = tail
        .char_indices()
        .take_while(|(_, ch)| ch.is_ascii_alphanumeric() || *ch == '-' || *ch == '_')
        .map(|(index, ch)| index + ch.len_utf8())
        .last()
        .unwrap_or(0);
    if count == 0 {
        None
    } else {
        Some(at + count)
    }
}

fn build_link(marker: &str, value: &str) -> Option<(String, String)> {
    if marker == "@[gh-user]" {
        let valid = !value.is_empty()
            && value.len() <= 39
            && value.starts_with(|c: char| c.is_ascii_alphanumeric())
            && value.ends_with(|c: char| c.is_ascii_alphanumeric());
        return valid.then(|| (format!("https://github.com/{value}"), format!("@{value}")));
    }
    let project = marker.split("proj=\"").nth(1)?.split('"').next()?;
    if !(project.starts_with("https://") || project.starts_with("http://")) {
        return None;
    }
    let base = project.trim_end_matches('/');
    // issue 与 PR 共用编号空间：两种标记都落成 `/issues/N`，GitHub 会按实际类型跳转
    Some((format!("{base}/issues/{value}"), format!("#{value}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explicit_forms_become_links() {
        let items =
            split("看 @[gh-user]octocat 和 #[gh-issue ; proj=\"https://github.com/o/r\"]12");
        let links: Vec<_> = items
            .iter()
            .filter_map(|item| match item {
                Inline::Link { href, children } => {
                    Some((href.clone(), crate::ir::flatten(children)))
                }
                _ => None,
            })
            .collect();
        assert_eq!(links.len(), 2);
        assert_eq!(links[0].0, "https://github.com/octocat");
        assert_eq!(links[0].1, "@octocat");
        assert_eq!(links[1].0, "https://github.com/o/r/issues/12");
        assert_eq!(links[1].1, "#12");
    }

    #[test]
    fn issue_and_pr_markers_are_equivalent() {
        let issue = split("#[gh-issue ; proj=\"https://github.com/o/r\"]7");
        let pr = split("#[gh-pr ; proj=\"https://github.com/o/r\"]7");
        let href = |items: &[Inline]| match &items[0] {
            Inline::Link { href, .. } => href.clone(),
            _ => String::new(),
        };
        assert_eq!(href(&issue), "https://github.com/o/r/issues/7");
        assert_eq!(href(&pr), "https://github.com/o/r/issues/7");
    }

    #[test]
    fn bare_at_and_hash_stay_plain() {
        let items = split("@octocat 和 #12，邮箱 a@b.com");
        assert!(items.iter().all(|item| matches!(item, Inline::Text(_))));
    }
}

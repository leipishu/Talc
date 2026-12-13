//! `@octocat` → GitHub 用户主页。
//!
//! 与前端 `src/ext/github.ts` 同一条规则：`@` 前面必须是空白或标点，
//! 用户名是字母数字与连字符、最长 39、不能以连字符收尾。
//! `#123` / `GH-123` 需要仓库 slug，而它还没进 IPC 契约，所以这里不认。

use crate::ir::Inline;

const BOUNDARY: &[char] = &[
    ' ', '\n', '\t', '(', '[', '{', '，', '。', '、', '；', '：', '！', '？', '"', '\'', '（', '【',
];

/// 把一段文字拆成「普通文字 + 提及链接」。
pub fn split(text: &str) -> Vec<Inline> {
    if !text.contains('@') {
        return vec![Inline::Text(text.to_string())];
    }

    let mut out = Vec::new();
    let mut plain = String::new();
    let chars: Vec<char> = text.chars().collect();
    let mut at = 0;

    while at < chars.len() {
        let boundary = at == 0 || BOUNDARY.contains(&chars[at - 1]);
        if chars[at] != '@' || !boundary {
            plain.push(chars[at]);
            at += 1;
            continue;
        }

        let start = at + 1;
        let mut end = start;
        while end < chars.len() && (chars[end].is_ascii_alphanumeric() || chars[end] == '-') {
            end += 1;
        }
        let login: String = chars[start..end].iter().collect();
        let valid = !login.is_empty()
            && login.len() <= 39
            && !login.starts_with('-')
            && !login.ends_with('-');

        if !valid {
            plain.push('@');
            at += 1;
            continue;
        }

        if !plain.is_empty() {
            out.push(Inline::Text(std::mem::take(&mut plain)));
        }
        out.push(Inline::Link {
            href: format!("https://github.com/{login}"),
            children: vec![Inline::Text(format!("@{login}"))],
        });
        at = end;
    }

    if !plain.is_empty() {
        out.push(Inline::Text(plain));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mention_becomes_link() {
        let items = split("提及：@octocat 和 @rust-lang");
        let links: Vec<_> = items
            .iter()
            .filter(|item| matches!(item, Inline::Link { .. }))
            .collect();
        assert_eq!(links.len(), 2);
        match links[0] {
            Inline::Link { href, .. } => assert_eq!(href, "https://github.com/octocat"),
            _ => unreachable!(),
        }
    }

    #[test]
    fn email_is_not_a_mention() {
        let items = split("test@example.com");
        assert!(items.iter().all(|item| matches!(item, Inline::Text(_))));
    }
}

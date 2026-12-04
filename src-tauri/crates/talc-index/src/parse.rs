//! 把一篇 Markdown 拆成索引需要的东西：标题、别名、标签、标题层级、链接、任务。
//!
//! 解析规则刻意与编辑器里看到的一致：围栏代码块与行内代码里的 `[[...]]`、`#tag`
//! 不算数，缩进四空格的行不可能是标题。少一条规则，索引就会和界面说的不一样。

use talc_md::split;

use crate::model::{Heading, LinkKind, LinkRef, NoteMeta, TaskRef};
use crate::yaml;

const MARKDOWN_EXT: [&str; 3] = ["md", "markdown", "mdx"];

pub fn is_markdown(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    match name.rsplit_once('.') {
        Some((_, ext)) => MARKDOWN_EXT
            .iter()
            .any(|item| item.eq_ignore_ascii_case(ext)),
        None => false,
    }
}

/// 去掉 Markdown 扩展名；其他扩展名原样保留。
pub fn strip_ext(path: &str) -> &str {
    let name_start = path.rfind('/').map_or(0, |at| at + 1);
    match path[name_start..].rfind('.') {
        Some(dot) => {
            let ext = &path[name_start + dot + 1..];
            if MARKDOWN_EXT
                .iter()
                .any(|item| item.eq_ignore_ascii_case(ext))
            {
                &path[..name_start + dot]
            } else {
                path
            }
        }
        None => path,
    }
}

/// 去掉目录与扩展名的文件名；`[[笔记]]` 靠它匹配。
pub fn stem(path: &str) -> &str {
    let stripped = strip_ext(path);
    stripped.rsplit('/').next().unwrap_or(stripped)
}

fn fence_marker(line: &str) -> Option<(u8, usize)> {
    let indent = line.len() - line.trim_start_matches(' ').len();
    if indent > 3 {
        return None;
    }
    let rest = &line[indent..];
    let marker = *rest.as_bytes().first()?;
    if marker != b'`' && marker != b'~' {
        return None;
    }
    let len = rest.bytes().take_while(|byte| *byte == marker).count();
    if len < 3 {
        return None;
    }
    Some((marker, len))
}

fn heading_of(line: &str) -> Option<(u8, String)> {
    let indent = line.len() - line.trim_start_matches(' ').len();
    if indent > 3 {
        return None;
    }
    let rest = &line[indent..];
    let level = rest.bytes().take_while(|byte| *byte == b'#').count();
    if level == 0 || level > 6 {
        return None;
    }
    let after = &rest[level..];
    // `#标签` 没有空格，是标签不是标题
    if !after.starts_with(' ') && !after.starts_with('\t') {
        return None;
    }
    let text = after.trim().trim_end_matches('#').trim();
    if text.is_empty() {
        return None;
    }
    Some((level as u8, text.to_string()))
}

fn task_of(line: &str) -> Option<(bool, String)> {
    let trimmed = line.trim_start();
    let rest = trimmed.strip_prefix(['-', '*', '+'])?;
    if !rest.starts_with(' ') && !rest.starts_with('\t') {
        return None;
    }
    let rest = rest.trim_start().strip_prefix('[')?;
    let mut chars = rest.chars();
    let mark = chars.next()?;
    if chars.next() != Some(']') {
        return None;
    }
    let done = match mark {
        ' ' => false,
        'x' | 'X' => true,
        _ => return None,
    };
    let text = chars.as_str().trim().to_string();
    Some((done, text))
}

/// 行内代码的字节区间。里面的内容既不建链也不打标签。
fn inline_code_spans(line: &str) -> Vec<(usize, usize)> {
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

fn inside(spans: &[(usize, usize)], at: usize) -> bool {
    spans.iter().any(|(start, end)| at >= *start && at < *end)
}

struct MdLink {
    /// `[` 的位置
    text_start: usize,
    /// `)` 之后的位置
    end: usize,
    target_start: usize,
    target_end: usize,
    image: bool,
}

/// `[文字](目标 "标题")` / `![说明](图.png)`。返回目标文本在行内的字节区间。
fn md_links(line: &str) -> Vec<MdLink> {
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

fn collect_links(line: &str, start: usize, number: usize, out: &mut Vec<LinkRef>) {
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
fn wiki_spans(line: &str) -> Vec<(usize, usize)> {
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
fn collect_tags(line: &str, out: &mut Vec<String>) {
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

fn push_unique(list: &mut Vec<String>, value: &str) {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return;
    }
    if list.iter().any(|item| item.eq_ignore_ascii_case(trimmed)) {
        return;
    }
    list.push(trimmed.to_string());
}

/// 解析一篇文档。`path` 是库内相对路径（`/` 分隔），`mtime`/`size` 由调用方给。
pub fn parse(path: &str, text: &str, mtime: u64, size: u64) -> NoteMeta {
    let front = split(text);
    let fields = yaml::parse(&front.inner);

    let mut headings: Vec<Heading> = Vec::new();
    let mut links: Vec<LinkRef> = Vec::new();
    let mut tasks: Vec<TaskRef> = Vec::new();
    let mut tags: Vec<String> = Vec::new();
    let mut title: Option<String> = None;
    let mut fence: Option<(u8, usize)> = None;

    let mut number = text[..front.end].matches('\n').count();
    let mut offset = front.end;

    for raw in text[front.end..].split_inclusive('\n') {
        number += 1;
        let line = raw.trim_end_matches(['\n', '\r']);

        if let Some((marker, len)) = fence_marker(line) {
            match fence {
                None => fence = Some((marker, len)),
                Some((open, open_len)) if open == marker && len >= open_len => fence = None,
                Some(_) => {}
            }
            offset += raw.len();
            continue;
        }
        if fence.is_some() {
            offset += raw.len();
            continue;
        }

        if let Some((level, text)) = heading_of(line) {
            if level == 1 && title.is_none() {
                title = Some(text.clone());
            }
            headings.push(Heading {
                level,
                text,
                line: number,
            });
        }

        if let Some((done, text)) = task_of(line) {
            tasks.push(TaskRef {
                line: number,
                text,
                done,
            });
        }

        collect_links(line, offset, number, &mut links);
        collect_tags(line, &mut tags);

        offset += raw.len();
    }

    if let Some(values) = yaml::pick(&fields, &["tags"]) {
        for value in values {
            // front-matter 里允许写 `#标签`，统一去掉井号
            push_unique(&mut tags, value.trim_start_matches('#'));
        }
    }

    let mut aliases: Vec<String> = Vec::new();
    if let Some(values) = yaml::pick(&fields, &["aliases", "alias"]) {
        for value in values {
            push_unique(&mut aliases, value);
        }
    }

    let title = yaml::pick(&fields, &["title"])
        .and_then(|values| values.first().cloned())
        .or(title)
        .unwrap_or_else(|| stem(path).to_string());

    NoteMeta {
        path: path.to_string(),
        mtime,
        size,
        title,
        aliases,
        tags,
        headings,
        links,
        tasks,
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn parsed(text: &str) -> NoteMeta {
        parse("dir/note.md", text, 1, text.len() as u64)
    }

    #[test]
    fn takes_title_from_first_h1_or_file_name() {
        assert_eq!(parsed("# 标题\n\n正文\n").title, "标题");
        assert_eq!(parsed("没有标题\n").title, "note");
        assert_eq!(
            parsed("---\ntitle: 属性标题\n---\n# H1\n").title,
            "属性标题"
        );
    }

    #[test]
    fn reads_aliases_and_tags() {
        let note = parsed("---\naliases: [别名, other]\ntags:\n  - 项目/设计\n---\n\n#tag 正文\n");
        assert_eq!(note.aliases, vec!["别名", "other"]);
        assert_eq!(note.tags, vec!["tag", "项目/设计"]);
    }

    #[test]
    fn tags_follow_cjk_punctuation() {
        let note = parsed("标签：#想法 与 #项目/设计 与 （#括号里）\n");
        assert_eq!(note.tags, vec!["想法", "项目/设计", "括号里"]);
    }

    #[test]
    fn ignores_heading_anchor_inside_wikilink() {
        let note = parsed("见 [[#一个小节]] 与 [[笔记#小节|别名]]\n");
        assert!(note.tags.is_empty());
    }

    #[test]
    fn ignores_hashes_that_are_not_tags() {
        let note = parsed("# 标题\n\n## 小节\n\n见 [锚点](#小节) 与 `#代码` 与 #123。\n");
        assert!(note.tags.is_empty());
    }

    #[test]
    fn collects_wiki_and_markdown_links_with_spans() {
        let text = "# 标题\n\n见 [[目标]] 与 [[目标#小节|别名]] 与 [文字](其他.md)。\n";
        let note = parsed(text);
        assert_eq!(note.links.len(), 3);
        let first = &note.links[0];
        assert_eq!(first.target, "目标");
        assert_eq!(&text[first.start..first.end], "目标");
        assert_eq!(note.links[1].sub.as_deref(), Some("小节"));
        assert_eq!(note.links[1].alias.as_deref(), Some("别名"));
        assert_eq!(note.links[2].kind, LinkKind::Markdown);
        assert_eq!(note.links[2].target, "其他");
    }

    #[test]
    fn skips_links_inside_code() {
        let note = parsed("```\n[[围栏]]\n```\n\n行内 `[[代码]]` 不算\n");
        assert!(note.links.is_empty());
    }

    #[test]
    fn counts_embeds() {
        let note = parsed("![[图片.png]]\n\n![[另一篇]]\n");
        assert_eq!(note.links.len(), 2);
        assert!(note.links.iter().all(|link| link.embed));
    }

    #[test]
    fn reads_tasks() {
        let note = parsed("- [ ] 待办\n- [x] 已完成\n- 普通条目\n");
        assert_eq!(note.tasks.len(), 2);
        assert!(!note.tasks[0].done);
        assert!(note.tasks[1].done);
        assert_eq!(note.tasks[0].text, "待办");
    }

    #[test]
    fn keeps_line_numbers_across_front_matter() {
        let note = parsed("---\ntags: [a]\n---\n\n# 标题\n\n## 小节\n");
        assert_eq!(note.headings[0].line, 5);
        assert_eq!(note.headings[1].line, 7);
    }

    #[test]
    fn recognises_markdown_extensions() {
        assert!(is_markdown("a/b.md"));
        assert!(is_markdown("a/b.MDX"));
        assert!(!is_markdown("a/b.png"));
        assert_eq!(stem("a/b.md"), "b");
        assert_eq!(stem("b.markdown"), "b");
    }
}

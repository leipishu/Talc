//! 把一篇 Markdown 拆成索引需要的东西：标题、别名、标签、标题层级、链接、任务。
//!
//! 解析规则刻意与编辑器里看到的一致：围栏代码块与行内代码里的 `[[...]]`、`#tag`
//! 不算数，缩进四空格的行不可能是标题。少一条规则，索引就会和界面说的不一样。
//!
//! 文件按职责拆开：`links` 双链与 Markdown 链接、`tags` 行内标签、这里留
//! 文本层原语（扩展名、围栏、标题、任务）与总入口 `parse`。

mod links;
mod tags;

#[cfg(test)]
mod tests;

use talc_md::split;

use crate::model::{Heading, LinkRef, NoteMeta, TaskRef};
use crate::yaml;

use links::collect_links;
use tags::{collect_tags, push_unique};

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

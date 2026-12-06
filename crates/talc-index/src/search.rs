//! 查询执行。一次遍历同时回答"这篇匹配吗"和"哪几行命中"，
//! 避免为了 AND 语义把每篇正文扫两遍。

use crate::index::Index;
use crate::model::{NoteMeta, SearchHit, SearchResult, Span};
use crate::query::{self, Query};

/// 大小写不敏感的字节查找。ASCII 折叠，中文原样——
/// 不分配小写副本，是搜索能压进预算的关键。
pub fn find_ci(haystack: &[u8], needle: &[u8], from: usize) -> Option<usize> {
    if needle.is_empty() || haystack.len() < needle.len() {
        return None;
    }
    let last = haystack.len() - needle.len();
    if from > last {
        return None;
    }
    let first = needle[0].to_ascii_lowercase();
    let mut at = from;

    while at <= last {
        let rel = haystack[at..=last]
            .iter()
            .position(|byte| byte.to_ascii_lowercase() == first)?;
        let start = at + rel;
        let hit = haystack[start..start + needle.len()]
            .iter()
            .zip(needle)
            .all(|(left, right)| left.to_ascii_lowercase() == *right);
        if hit {
            return Some(start);
        }
        at = start + 1;
    }
    None
}

pub fn contains(haystack: &str, needle: &str, match_case: bool) -> bool {
    if needle.is_empty() {
        return false;
    }
    if match_case {
        return haystack.contains(needle);
    }
    find_ci(
        haystack.as_bytes(),
        needle.to_ascii_lowercase().as_bytes(),
        0,
    )
    .is_some()
}

fn utf16_len(text: &str) -> usize {
    text.chars().map(char::len_utf16).sum()
}

fn spans_of(line: &str, found: &[(usize, usize)]) -> Vec<Span> {
    if found.is_empty() {
        return Vec::new();
    }
    let mut sorted = found.to_vec();
    sorted.sort_unstable();
    let mut merged: Vec<(usize, usize)> = Vec::new();
    for (start, end) in sorted {
        match merged.last_mut() {
            Some(last) if start <= last.1 => last.1 = last.1.max(end),
            _ => merged.push((start, end)),
        }
    }
    merged
        .into_iter()
        .map(|(start, end)| Span {
            start: utf16_len(&line[..start]),
            end: utf16_len(&line[..end]),
        })
        .collect()
}

fn tag_matches(tags: &[String], wanted: &str) -> bool {
    let wanted = wanted.to_lowercase();
    tags.iter().any(|tag| {
        let tag = tag.to_lowercase();
        tag == wanted || tag.starts_with(&format!("{wanted}/"))
    })
}

fn lower_contains(haystack: &str, needle: &str) -> bool {
    haystack.to_lowercase().contains(&needle.to_lowercase())
}

pub(crate) fn meta_passes(meta: &NoteMeta, query: &Query) -> bool {
    if !query.tags.iter().all(|tag| tag_matches(&meta.tags, tag)) {
        return false;
    }
    if query
        .negated_tags
        .iter()
        .any(|tag| tag_matches(&meta.tags, tag))
    {
        return false;
    }
    if !query
        .paths
        .iter()
        .all(|path| lower_contains(&meta.path, path))
    {
        return false;
    }
    let name = meta.path.rsplit('/').next().unwrap_or(&meta.path);
    if !query.files.iter().all(|file| lower_contains(name, file)) {
        return false;
    }
    match query.task {
        Some(done) => meta.tasks.iter().any(|task| task.done == done),
        None => true,
    }
}

/// `section:` 允许的范围：标题行到下一个同级（或更高级）标题之前。
fn section_ranges(meta: &NoteMeta, query: &Query) -> Option<Vec<(usize, usize)>> {
    if query.sections.is_empty() {
        return None;
    }
    let mut out = Vec::new();
    for (at, heading) in meta.headings.iter().enumerate() {
        let hit = query
            .sections
            .iter()
            .any(|section| lower_contains(&heading.text, section));
        if !hit {
            continue;
        }
        let end = meta.headings[at + 1..]
            .iter()
            .find(|next| next.level <= heading.level)
            .map_or(usize::MAX, |next| next.line);
        out.push((heading.line, end));
    }
    Some(out)
}

fn in_ranges(line: usize, ranges: &Option<Vec<(usize, usize)>>) -> bool {
    match ranges {
        None => true,
        Some(list) => list
            .iter()
            .any(|(start, end)| line >= *start && line < *end),
    }
}

struct NoteScan {
    hits: Vec<(usize, String, Vec<Span>)>,
    complete: bool,
}

pub fn run(index: &Index, input: &str, limit: usize) -> SearchResult {
    let query = query::parse(input);
    let empty = SearchResult {
        hits: Vec::new(),
        total: 0,
        files: 0,
        truncated: false,
    };
    if query.is_empty() {
        return empty;
    }

    let cap = limit.clamp(1, 1000);
    let needles = query.needles();
    let negated: Vec<String> = query.negated.iter().map(|term| term.text.clone()).collect();
    let mut hits: Vec<SearchHit> = Vec::new();
    let mut total = 0;
    let mut files = 0;

    for (path, meta, text) in index.each_note() {
        if !meta_passes(meta, &query) {
            continue;
        }

        let scan = scan_with(meta, text, &needles, &negated, &query);
        if !scan.complete {
            continue;
        }
        files += 1;

        // 只有过滤器（`tag:` / `path:`）或只有排除项时，没有可高亮的行：
        // 给一条指向首行的占位命中，面板才列得出这个文件。
        let lines = if scan.hits.is_empty() && !query.has_terms() {
            vec![(1usize, String::new(), Vec::new())]
        } else {
            scan.hits
        };
        total += lines.len();
        for (line, text, spans) in lines {
            if hits.len() >= cap {
                break;
            }
            hits.push(SearchHit {
                path: path.to_string(),
                title: meta.title.clone(),
                line,
                text,
                spans,
            });
        }
    }

    SearchResult {
        truncated: total > hits.len(),
        hits,
        total,
        files,
    }
}

/// 与 `scan_lines` 同一段逻辑，但带上 meta 才能算 `section:` 的范围。
fn scan_with(
    meta: &NoteMeta,
    text: &str,
    needles: &[String],
    negated: &[String],
    query: &Query,
) -> NoteScan {
    let ranges = section_ranges(meta, query);
    let mut found = vec![false; needles.len()];
    let mut hits: Vec<(usize, String, Vec<Span>)> = Vec::new();

    for (index, line) in text.lines().enumerate() {
        let number = index + 1;
        if !query.lines.is_empty() && !query.lines.contains(&number) {
            continue;
        }
        if !in_ranges(number, &ranges) {
            continue;
        }
        if negated
            .iter()
            .any(|needle| find_ci(line.as_bytes(), needle.as_bytes(), 0).is_some())
        {
            return NoteScan {
                hits: Vec::new(),
                complete: false,
            };
        }

        let mut spans: Vec<(usize, usize)> = Vec::new();
        for (at, needle) in needles.iter().enumerate() {
            let bytes = line.as_bytes();
            let mut from = 0;
            while let Some(start) = find_ci(bytes, needle.as_bytes(), from) {
                spans.push((start, start + needle.len()));
                found[at] = true;
                from = start + needle.len().max(1);
            }
        }
        if !spans.is_empty() {
            hits.push((number, line.to_string(), spans_of(line, &spans)));
        }
    }

    NoteScan {
        hits,
        complete: found.iter().all(|value| *value),
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn finds_ascii_case_insensitively() {
        assert_eq!(find_ci(b"Hello World", b"world", 0), Some(6));
        assert_eq!(find_ci(b"hello", b"xyz", 0), None);
        assert!(contains("中文 Talc", "talc", false));
        assert!(!contains("中文 Talc", "TALC", true));
    }

    #[test]
    fn reports_utf16_spans() {
        let line = "见 😀 Talc";
        let at = line.find("Talc").unwrap();
        let spans = spans_of(line, &[(at, at + 4)]);
        // 😀 占两个 UTF-16 码元：1 + 1 + 2 + 1 = 5
        assert_eq!(spans[0].start, 5);
        assert_eq!(spans[0].end, 9);
    }
}

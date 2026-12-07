//! 搜索替换：只在"这一篇确实匹配整条查询"的文件里替换词条。
//! 逐文件原子写，跳过的（编辑器里有未保存改动）单独报告。

use std::path::Path;

use talc_core::{codes, AppError, Result};
use talc_vault::write_text;

use crate::index::Index;
use crate::model::ReplaceReport;
use crate::query;
use crate::search;

fn replace_term(text: &str, needle: &str, replacement: &str, match_case: bool) -> (String, usize) {
    if needle.is_empty() {
        return (text.to_string(), 0);
    }
    if match_case {
        return (
            text.replace(needle, replacement),
            text.matches(needle).count(),
        );
    }

    let lowered = needle.to_ascii_lowercase();
    let haystack = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut cursor = 0;
    let mut count = 0;

    while let Some(start) = search::find_ci(haystack, lowered.as_bytes(), cursor) {
        out.push_str(&text[cursor..start]);
        out.push_str(replacement);
        cursor = start + needle.len();
        count += 1;
    }
    out.push_str(&text[cursor..]);
    (out, count)
}

/// 执行替换。`skip` 是编辑器里有未保存改动的库内相对路径——
/// 那些文件不能写，否则用户手里的字会被磁盘上的版本顶掉。
pub fn apply(
    index: &Index,
    root: &Path,
    input: &str,
    replacement: &str,
    skip: &[String],
) -> Result<ReplaceReport> {
    let query = query::parse(input);
    if query.is_empty() || !query.has_terms() {
        return Err(AppError::new(codes::SEARCH_NO_TERMS, input.to_string()));
    }
    let mut report = ReplaceReport::default();
    for (path, meta, text) in index.each_note() {
        if !search::meta_passes(meta, &query) {
            continue;
        }
        if skip.iter().any(|item| item == path) {
            report.skipped.push(path.to_string());
            continue;
        }

        let mut next = text.to_string();
        let mut hits = 0;
        for term in &query.terms {
            let (updated, count) = replace_term(&next, &term.text, replacement, query.match_case);
            next = updated;
            hits += count;
        }
        if hits == 0 {
            continue;
        }

        write_text(&root.join(path), &next)?;
        report.files.push(path.to_string());
        report.count += hits;
    }

    Ok(report)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn replaces_case_insensitively() {
        let (text, count) = replace_term("Talc talc TALC", "talc", "Talc!", false);
        assert_eq!(text, "Talc! Talc! Talc!");
        assert_eq!(count, 3);
    }

    #[test]
    fn respects_match_case() {
        let (text, count) = replace_term("Talc talc", "talc", "x", true);
        assert_eq!(text, "Talc x");
        assert_eq!(count, 1);
    }

    #[test]
    fn replaces_chinese_terms() {
        let (text, count) = replace_term("设计是设计者的工作", "设计", "规划", false);
        assert_eq!(text, "规划是规划者的工作");
        assert_eq!(count, 2);
    }
}

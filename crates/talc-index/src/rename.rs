//! 重命名联动：只改链接 token，正文其余部分原样保留。
//!
//! 链接的目标文本在解析阶段就记下了字节区间（`LinkRef::start/end`），
//! 这里按区间从后往前替换，不会碰到 `[[`、`|别名`、`#标题`。

use std::path::Path;

use talc_core::Result;
use talc_vault::write_text;

use crate::index::Index;
use crate::model::RenameReport;
use crate::parse;

/// 新名字在库里唯一就写 basename，否则写库根相对路径。
fn new_target(index: &Index, from: &str, to: &str) -> String {
    let stem = parse::stem(to);
    if index.name_collides(stem, from) {
        parse::strip_ext(to).to_string()
    } else {
        stem.to_string()
    }
}

pub fn rewrite_links(
    index: &Index,
    root: &Path,
    from: &str,
    to: &str,
    skip: &[String],
) -> Result<RenameReport> {
    let mut report = RenameReport::default();
    let target = new_target(index, from, to);

    for (path, meta, text) in index.each_note() {
        if path == from {
            continue;
        }
        let mut spans: Vec<(usize, usize)> = meta
            .links
            .iter()
            .filter(|link| link.resolved.as_deref() == Some(from))
            .map(|link| (link.start, link.end))
            .collect();
        if spans.is_empty() {
            continue;
        }
        if skip.iter().any(|item| item == path) {
            report.skipped.push(path.to_string());
            continue;
        }

        spans.sort_unstable_by_key(|span| std::cmp::Reverse(span.0));
        let mut next = text.to_string();
        for (start, end) in &spans {
            if *end > next.len() || *start > *end {
                continue;
            }
            next.replace_range(*start..*end, &target);
        }

        write_text(&root.join(path), &next)?;
        report.files.push(path.to_string());
        report.rewritten += spans.len();
    }

    Ok(report)
}

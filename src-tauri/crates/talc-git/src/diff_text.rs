//! 文本 diff 与提交详情：`git diff` 的原始输出、结构化解析、`git show` 汇总。

use std::path::Path;

use talc_core::Result;

use crate::diff as diff_parser;
use crate::diff::Diff;
use crate::exec::{run, unquote_path};
use crate::fast;

pub fn diff(root: &Path, path: Option<&str>, staged: bool, commit: Option<&str>) -> Result<String> {
    fast::diff(root, path, staged, commit).or_else(|_| diff_cli(root, path, staged, commit))
}

/// Unified diff of one path (or the whole tree when `path` is `None`).
///
/// `staged` compares HEAD with the index, otherwise the index with the
/// worktree — the same split `git status` shows in its two columns.
pub(super) fn diff_cli(
    root: &Path,
    path: Option<&str>,
    staged: bool,
    commit: Option<&str>,
) -> Result<String> {
    let mut args: Vec<&str> = vec!["diff", "--no-color", "--no-ext-diff", "-U3", "-M"];
    if staged {
        args.push("--cached");
    }
    if let Some(reference) = commit {
        // `<commit> --` shows what that commit changed.
        args = vec![
            "show",
            "--no-color",
            "--no-ext-diff",
            "-U3",
            "-M",
            "--format=",
            reference,
        ];
    }
    if let Some(target) = path {
        args.push("--");
        args.push(target);
    }

    let raw = run(root, &args)?;
    if !raw.trim().is_empty() || commit.is_some() {
        return Ok(raw);
    }

    // Untracked files never show up in `git diff`; synthesise an all-added
    // patch so the panel can render them like any other change.
    let Some(target) = path else {
        return Ok(raw);
    };
    // 干净文件、已全部暂存的文件 diff 也是空的：只有真正未跟踪的文件才补全新增，
    // 否则整个文件会被画成一片绿。
    if run(root, &["ls-files", "--error-unmatch", "--", target]).is_ok() {
        return Ok(raw);
    }
    Ok(synth_untracked(root, target))
}

/// An untracked file has no diff of its own; synthesise an all-added patch so
/// the panel can render it like any other change.
pub(super) fn synth_untracked(root: &Path, target: &str) -> String {
    let full = root.join(target.replace('/', std::path::MAIN_SEPARATOR_STR));
    let Ok(text) = std::fs::read_to_string(&full) else {
        return String::new();
    };
    let lines: Vec<&str> = text.lines().collect();
    let mut out =
        format!("diff --git a/{target} b/{target}\nnew file\n--- /dev/null\n+++ b/{target}\n");
    out.push_str(&format!("@@ -0,0 +1,{} @@\n", lines.len()));
    for line in lines {
        out.push('+');
        out.push_str(line);
        out.push('\n');
    }
    out
}

/// Structured version of [`diff`], ready to be laid out by the UI.
pub fn diff_parsed(
    root: &Path,
    path: Option<&str>,
    staged: bool,
    commit: Option<&str>,
) -> Result<Diff> {
    Ok(diff_parser::parse(&diff(root, path, staged, commit)?))
}

// ── commit detail ─────────────────────────────────────────────────────────

/// `--numstat` collapses renames into `old => new` (or `dir/{a => b}.md`).
/// Only the destination matters for the file list.
pub(super) fn final_segment(path: &str) -> String {
    if let Some((_, tail)) = path.rsplit_once(" => ") {
        return tail.trim().to_string();
    }
    if let (Some(open), Some(close)) = (path.find('{'), path.find('}')) {
        if open < close {
            let prefix = &path[..open];
            let inner = &path[open + 1..close];
            let suffix = &path[close + 1..];
            if let Some((_, tail)) = inner.split_once(" => ") {
                return format!("{prefix}{}{suffix}", tail.trim());
            }
        }
    }
    path.to_string()
}

pub(super) fn split_numstat(raw: &str) -> Vec<(String, u32, u32, bool)> {
    let mut out = Vec::new();
    for line in raw.lines() {
        let mut fields = line.splitn(3, '\t');
        let (Some(add), Some(del), Some(path)) = (fields.next(), fields.next(), fields.next())
        else {
            continue;
        };
        let binary = add == "-" || del == "-";
        out.push((
            final_segment(&unquote_path(path)),
            add.parse().unwrap_or(0),
            del.parse().unwrap_or(0),
            binary,
        ));
    }
    out
}

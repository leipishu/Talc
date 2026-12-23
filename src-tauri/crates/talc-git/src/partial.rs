//! 块级暂存：把选中的 hunk 应用到暂存区，或从暂存区反向取消。
//!
//! 前端只传「文件 + hunk 序号 + 当前看的是哪一侧」，补丁由 Rust 现算现拼：
//! 暂存区随时可能被别的动作改掉，相信前端手里的旧 diff 只会得到 `patch_stale`。

use std::io::Write;
use std::path::Path;
use std::process::Stdio;

use talc_core::{codes, AppError, Result};

use crate::exec::{command, exclusive, rev_parse, valid_path};
use crate::model::GitOutcome;
use crate::outcome::{blocked, finish};

/// 从 unified diff 文本里只取出第 `index` 个 hunk，拼成一份只含该 hunk 的补丁。
fn build_patch(raw: &str, index: usize) -> Option<String> {
    let mut lines = raw.lines().peekable();
    let mut header: Vec<&str> = Vec::new();
    while let Some(line) = lines.peek() {
        if line.starts_with("@@") {
            break;
        }
        header.push(lines.next()?);
    }
    let mut hunks: Vec<Vec<&str>> = Vec::new();
    for line in lines {
        if line.starts_with("@@") {
            hunks.push(vec![line]);
        } else if let Some(current) = hunks.last_mut() {
            current.push(line);
        }
    }
    let selected = hunks.get(index)?;
    let mut out = header.join("\n");
    out.push('\n');
    out.push_str(&selected.join("\n"));
    out.push('\n');
    Some(out)
}

/// `staged = true` 表示当前看的是「已暂存」的差异：把该 hunk 反向应用，从暂存区拿掉。
pub fn stage_hunk(root: &Path, file: &str, hunk: usize, staged: bool) -> Result<GitOutcome> {
    let _guard = exclusive();
    valid_path(file)?;
    let raw = crate::diff(root, Some(file), staged, None)?;
    let Some(patch) = build_patch(&raw, hunk) else {
        return Ok(blocked(
            codes::GIT_PATCH_STALE,
            "git.hintPatchStale",
            vec![file.to_string()],
        ));
    };
    let before = rev_parse(root, "HEAD");
    let mut cmd = command(root, &["apply", "--cached", "--whitespace=nowarn"]);
    if staged {
        cmd.arg("-R");
    }
    cmd.arg("-")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = cmd
        .spawn()
        .map_err(|err| AppError::io(codes::GIT_MISSING, &err))?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(patch.as_bytes())
            .map_err(|err| AppError::io(codes::GIT_FAILED, &err))?;
    }
    let output = child
        .wait_with_output()
        .map_err(|err| AppError::io(codes::GIT_FAILED, &err))?;
    Ok(finish(root, before.as_deref(), &output, ""))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::build_patch;

    #[test]
    fn keeps_header_and_only_the_selected_hunk() {
        let raw = "diff --git a/a.md b/a.md\n--- a/a.md\n+++ b/a.md\n@@ -1,2 +1,2 @@\n-a\n+b\n c\n@@ -10,2 +10,2 @@\n-x\n+y\n z\n";
        let first = build_patch(raw, 0).unwrap();
        assert!(first.contains("diff --git a/a.md b/a.md"));
        assert!(first.contains("@@ -1,2 +1,2 @@"));
        assert!(!first.contains("@@ -10,2 +10,2 @@"));
        let second = build_patch(raw, 1).unwrap();
        assert!(second.contains("@@ -10,2 +10,2 @@"));
        assert!(!second.contains("@@ -1,2 +1,2 @@"));
        assert!(build_patch(raw, 2).is_none());
    }
}

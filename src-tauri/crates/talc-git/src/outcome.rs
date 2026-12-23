//! 写操作的结果模型与 git 失败分类。
//!
//! 设计见 RFC-0018 §3.5 / §4.1：`AppError` 只留给基础设施错误（找不到 git、路径非法），
//! git 自己失败、冲突、前置条件不满足都是**正常返回值**——界面要据此显示输出、
//! 给出行动建议或弹出选择对话框。

use std::path::Path;
use std::process::Output;

use talc_core::codes;

use crate::model::{GitOutcome, OperationState};

/// 随结果返回的 git 输出上限：够看清失败原因，又不至于把整段进度日志塞过 IPC。
const OUTPUT_LIMIT: usize = 8 * 1024;

pub fn done(message: &str, changed: Vec<String>, operation: Option<OperationState>) -> GitOutcome {
    GitOutcome {
        kind: "done".to_string(),
        message: message.trim().to_string(),
        changed,
        operation,
        ..GitOutcome::default()
    }
}

pub fn blocked(code: &str, hint: &str, files: Vec<String>) -> GitOutcome {
    GitOutcome {
        kind: "blocked".to_string(),
        code: code.to_string(),
        hint: hint.to_string(),
        files,
        ..GitOutcome::default()
    }
}

pub fn conflict(
    conflicts: Vec<String>,
    message: &str,
    operation: Option<OperationState>,
) -> GitOutcome {
    GitOutcome {
        kind: "conflict".to_string(),
        message: message.trim().to_string(),
        conflicts,
        operation,
        ..GitOutcome::default()
    }
}

pub fn failed(code: &str, hint: &str, output: &str) -> GitOutcome {
    GitOutcome {
        kind: "failed".to_string(),
        code: code.to_string(),
        hint: hint.to_string(),
        output: output.to_string(),
        ..GitOutcome::default()
    }
}

/// 截取文本尾部：git 的失败原因几乎总在最后几行。
pub fn tail(text: &str) -> String {
    if text.len() <= OUTPUT_LIMIT {
        return text.trim().to_string();
    }
    let mut start = text.len() - OUTPUT_LIMIT;
    while start < text.len() && !text.is_char_boundary(start) {
        start += 1;
    }
    text[start..].trim().to_string()
}

pub fn combined(output: &Output) -> String {
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    match (stdout.trim().is_empty(), stderr.trim().is_empty()) {
        (false, false) => format!("{stderr}\n{stdout}"),
        (true, false) => stderr.to_string(),
        (false, true) => stdout.to_string(),
        (true, true) => String::new(),
    }
}

/// stderr/stdout → `(错误码, 提示文案键)`。提示键以 `git.hint` 开头，前端查不到就忽略。
pub fn classify(text: &str) -> (&'static str, &'static str) {
    let lower = text.to_lowercase();
    let has = |needle: &str| lower.contains(needle);

    if has("please tell me who you are")
        || has("unable to auto-detect email")
        || has("author identity unknown")
        || has("empty ident name")
    {
        return (codes::GIT_IDENTITY_MISSING, "git.hintIdentity");
    }
    if has("authentication failed")
        || has("could not read username")
        || has("terminal prompts disabled")
        || has("permission denied (publickey)")
        || has("access denied")
        || has("repository not found")
    {
        return (codes::GIT_AUTH_FAILED, "git.hintAuth");
    }
    if has("non-fast-forward")
        || has("updates were rejected")
        || has("fetch first")
        || has("failed to push some refs")
    {
        return (codes::GIT_NON_FAST_FORWARD, "git.hintNonFastForward");
    }
    if has("no upstream branch") || has("has no upstream branch") {
        return (codes::GIT_NO_UPSTREAM, "git.hintNoUpstream");
    }
    if has("would be overwritten")
        || has("local changes to the following files")
        || has("please commit your changes or stash them")
        || has("your local changes")
    {
        return (codes::GIT_LOCAL_CHANGES, "git.hintLocalChanges");
    }
    if has("not fully merged") {
        return (codes::GIT_BRANCH_UNMERGED, "git.hintBranchUnmerged");
    }
    if has("need to specify how to reconcile divergent branches")
        || has("divergent branches")
        || has("have diverged")
    {
        return (codes::GIT_DIVERGED, "git.hintDiverged");
    }
    if has("nothing to commit") || has("no changes added to commit") {
        return (codes::GIT_NOTHING_TO_COMMIT, "");
    }
    if has("hook") && (has("failed") || has("declined") || has("aborted")) {
        return (codes::GIT_HOOK_FAILED, "git.hintHook");
    }
    if has("does not appear to be a git repository") || has("couldn't find remote ref") {
        return (codes::GIT_REMOTE_MISSING, "git.hintRemoteMissing");
    }
    if has("not a git repository") {
        return (codes::GIT_NOT_A_REPO, "");
    }
    (codes::GIT_FAILED, "")
}

pub fn from_output(output: &Output) -> GitOutcome {
    let text = combined(output);
    let (code, hint) = classify(&text);
    failed(code, hint, &tail(&text))
}

/// 写操作收尾：成功 → `done`；有冲突 → `conflict`；其余按 stderr 分类成 `failed`。
///
/// `before` 是操作前的 HEAD：成功时用它和新 HEAD 的差异列出受影响文件，
/// 前端据此重载编辑器标签（切分支之后工作区是干净的，光看 status 什么都拿不到）。
pub fn finish(root: &Path, before: Option<&str>, output: &Output, message: &str) -> GitOutcome {
    if output.status.success() {
        let after = crate::exec::rev_parse(root, "HEAD");
        let changed = head_changes(root, before, after.as_deref());
        return done(message, changed, crate::repo::operation_of(root));
    }
    let conflicts = crate::branch::conflicted_paths(root);
    if !conflicts.is_empty() {
        let text = combined(output);
        return conflict(conflicts, &tail(&text), crate::repo::operation_of(root));
    }
    from_output(output)
}

/// HEAD 移动前后的差异文件，加上工作区里仍未提交的改动。
pub fn head_changes(root: &Path, before: Option<&str>, after: Option<&str>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let ws = crate::repo::workspace(root).ok();
    let mut collect = |raw: Vec<String>| {
        for path in raw {
            match &ws {
                Some(ws) => {
                    if let Some(local) = ws.to_vault(&path) {
                        out.push(local);
                    }
                }
                None => out.push(path),
            }
        }
    };
    match (before, after) {
        (Some(old), Some(new)) if old != new => {
            if let Ok(raw) = crate::exec::run_z(root, &["diff", "--name-only", "-z", old, new]) {
                collect(raw);
            }
        }
        (None, Some(new)) => {
            if let Ok(raw) = crate::exec::run_z(root, &["ls-tree", "-r", "--name-only", "-z", new])
            {
                collect(raw);
            }
        }
        _ => {}
    }
    if let Ok(status) = crate::status::status(root) {
        out.extend(status.changes.into_iter().map(|change| change.path));
    }
    out.sort();
    out.dedup();
    out
}

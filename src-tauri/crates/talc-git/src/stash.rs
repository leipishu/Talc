//! 暂存（stash）：保存、应用、弹出、删除与查看差异。

use std::path::Path;

use talc_core::{codes, Result};

use crate::exec::{exclusive, rev_parse, run, spawn};
use crate::model::GitOutcome;
use crate::outcome::{blocked, combined, done, finish};

fn stash_ref(index: u32) -> String {
    format!("stash@{{{index}}}")
}

pub fn stash_push(
    root: &Path,
    message: Option<&str>,
    include_untracked: bool,
) -> Result<GitOutcome> {
    let _guard = exclusive();
    let status = crate::status::status(root)?;
    let paths: Vec<String> = status
        .changes
        .iter()
        .map(|change| change.path.clone())
        .collect();
    if paths.is_empty() {
        return Ok(blocked(codes::GIT_NOTHING_TO_COMMIT, "", Vec::new()));
    }
    let mut args: Vec<&str> = vec!["stash", "push"];
    if include_untracked {
        args.push("--include-untracked");
    }
    let message = message.map(str::trim).filter(|text| !text.is_empty());
    if let Some(message) = message {
        args.push("-m");
        args.push(message);
    }
    let output = spawn(root, &args)?;
    if output.status.success() {
        // 暂存之后工作区变干净，status 里看不到这些文件了：直接把暂存前的清单作为受影响路径。
        return Ok(done(
            &combined(&output),
            paths,
            crate::repo::operation_of(root),
        ));
    }
    Ok(finish(
        root,
        rev_parse(root, "HEAD").as_deref(),
        &output,
        "",
    ))
}

pub fn stash_apply(root: &Path, index: u32, pop: bool) -> Result<GitOutcome> {
    let _guard = exclusive();
    let before = rev_parse(root, "HEAD");
    let reference = stash_ref(index);
    let verb = if pop { "pop" } else { "apply" };
    let output = spawn(root, &["stash", verb, &reference])?;
    Ok(finish(root, before.as_deref(), &output, &combined(&output)))
}

pub fn stash_drop(root: &Path, index: u32) -> Result<GitOutcome> {
    let _guard = exclusive();
    let before = rev_parse(root, "HEAD");
    let reference = stash_ref(index);
    let output = spawn(root, &["stash", "drop", &reference])?;
    Ok(finish(root, before.as_deref(), &output, &combined(&output)))
}

/// 某条暂存的补丁，解析成与普通 diff 相同的结构。
pub fn stash_diff(root: &Path, index: u32) -> Result<crate::diff::Diff> {
    let reference = stash_ref(index);
    let raw = run(
        root,
        &["stash", "show", "-p", "--no-color", "-M", &reference],
    )?;
    let mut parsed = crate::diff::parse(&raw);
    crate::diff_text::localize(root, &mut parsed);
    Ok(parsed)
}

//! 写路径行为测试：暂存/丢弃/提交/分支/远端/暂存栈/冲突收尾。
//! 与 `tests.rs` 一样用临时仓库跑真实 `git`，不 mock 进程。

#![allow(clippy::unwrap_used)]

use std::fs;
use std::path::PathBuf;

use super::*;
use crate::exec::run;

fn sandbox(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-git-ops-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn seeded(tag: &str) -> PathBuf {
    let dir = sandbox(tag);
    run(&dir, &["init", "-q", "-b", "main"]).unwrap();
    run(&dir, &["config", "user.email", "t@example.com"]).unwrap();
    run(&dir, &["config", "user.name", "Talc"]).unwrap();
    run(&dir, &["config", "commit.gpgsign", "false"]).unwrap();
    fs::write(dir.join("note.md"), "# hi\n").unwrap();
    run(&dir, &["add", "-A"]).unwrap();
    run(&dir, &["commit", "-q", "-m", "init"]).unwrap();
    dir
}

fn commit_all(dir: &std::path::Path, message: &str) {
    let outcome = commit(dir, message, false, true).unwrap();
    assert_eq!(outcome.kind, "done", "{:?}", outcome.output);
}

#[test]
fn unstage_works_before_the_first_commit() {
    let dir = sandbox("unborn");
    run(&dir, &["init", "-q", "-b", "main"]).unwrap();
    fs::write(dir.join("first.md"), "a\n").unwrap();
    assert_eq!(stage(&dir, &["first.md".to_string()]).unwrap().kind, "done");

    let outcome = unstage(&dir, &["first.md".to_string()]).unwrap();
    assert_eq!(outcome.kind, "done", "{:?}", outcome.output);
    let change = status(&dir).unwrap().changes.into_iter().next().unwrap();
    assert_eq!(change.code, "??");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn discard_moves_untracked_directory_to_trash() {
    let dir = seeded("discard-dir");
    fs::create_dir_all(dir.join("drafts")).unwrap();
    fs::write(dir.join("drafts/a.md"), "x\n").unwrap();

    let outcome = discard(&dir, &dir, &["drafts/".to_string()]).unwrap();
    assert_eq!(outcome.kind, "done");
    assert!(!dir.join("drafts").exists(), "未跟踪目录应被移走");
    let trash = talc_vault::list_trash(&dir).unwrap();
    assert_eq!(trash.len(), 1, "应当进回收站而不是直接删除");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn discard_staged_file_returns_to_head() {
    let dir = seeded("discard-staged");
    fs::write(dir.join("note.md"), "# changed\n").unwrap();
    stage(&dir, &["note.md".to_string()]).unwrap();

    let outcome = discard(&dir, &dir, &["note.md".to_string()]).unwrap();
    assert_eq!(outcome.kind, "done");
    let text = fs::read_to_string(dir.join("note.md")).unwrap();
    assert!(text.contains("# hi") && !text.contains("changed"));
    assert!(status(&dir).unwrap().changes.is_empty());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn commit_with_nothing_staged_is_blocked_then_stages_all() {
    let dir = seeded("nothing-staged");
    fs::write(dir.join("note.md"), "# edited\n").unwrap();

    let blocked_outcome = commit(&dir, "edit", false, false).unwrap();
    assert_eq!(blocked_outcome.kind, "blocked");
    assert_eq!(blocked_outcome.code, "git.nothing_to_commit");

    let done_outcome = commit(&dir, "edit", false, true).unwrap();
    assert_eq!(done_outcome.kind, "done");
    assert!(done_outcome.changed.contains(&"note.md".to_string()));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn push_publishes_new_branch_and_sets_upstream() {
    let dir = seeded("push");
    let remote = sandbox("push-remote");
    run(&remote, &["init", "-q", "--bare"]).unwrap();
    let url = format!("file:///{}", remote.to_string_lossy().replace('\\', "/"));
    run(&dir, &["remote", "add", "origin", &url]).unwrap();

    let outcome = push(&dir, false).unwrap();
    if outcome.kind == "failed" && outcome.output.contains("NtCreateDirectoryObject") {
        // 受限令牌的测试进程拉不起 msys 的 sh（本地传输要经 shell）：这是运行环境的限制，不是产品行为
        return;
    }
    assert_eq!(outcome.kind, "done", "{:?}", outcome.output);
    let repo_status = status(&dir).unwrap();
    assert_eq!(repo_status.upstream, "origin/main");
    assert_eq!(repo_status.ahead, 0);
    let _ = fs::remove_dir_all(&dir);
    let _ = fs::remove_dir_all(&remote);
}

#[test]
fn checkout_blocks_on_local_changes_and_stashes_when_allowed() {
    let dir = seeded("checkout");
    run(&dir, &["checkout", "-q", "-b", "side"]).unwrap();
    fs::write(dir.join("note.md"), "# side\n").unwrap();
    commit_all(&dir, "side");
    run(&dir, &["checkout", "-q", "main"]).unwrap();
    fs::write(dir.join("note.md"), "# local edit\n").unwrap();

    let blocked_outcome = checkout(&dir, "side", false).unwrap();
    assert_eq!(blocked_outcome.kind, "blocked");
    assert_eq!(blocked_outcome.code, "git.local_changes");

    let done_outcome = checkout(&dir, "side", true).unwrap();
    assert_eq!(done_outcome.kind, "done", "{:?}", done_outcome.output);
    let repo_status = status(&dir).unwrap();
    assert_eq!(repo_status.branch, "side");
    assert!(repo_status.changes.is_empty());
    assert_eq!(refs(&dir).unwrap().stashes.len(), 1);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn stash_round_trip() {
    let dir = seeded("stash");
    fs::write(dir.join("note.md"), "# stash me\n").unwrap();

    let pushed = stash_push(&dir, Some("wip"), false).unwrap();
    assert_eq!(pushed.kind, "done");
    assert!(pushed.changed.contains(&"note.md".to_string()));
    assert!(status(&dir).unwrap().changes.is_empty());
    assert_eq!(refs(&dir).unwrap().stashes.len(), 1);
    assert!(!stash_diff(&dir, 0).unwrap().files.is_empty());

    let popped = stash_apply(&dir, 0, true).unwrap();
    assert_eq!(popped.kind, "done", "{:?}", popped.output);
    assert!(refs(&dir).unwrap().stashes.is_empty());
    assert!(status(&dir)
        .unwrap()
        .changes
        .iter()
        .any(|c| c.path == "note.md"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn branch_create_rename_delete() {
    let dir = seeded("branch-ops");
    assert_eq!(
        create_branch(&dir, "feat/x", None, false).unwrap().kind,
        "done"
    );
    assert!(refs(&dir).unwrap().refs.iter().any(|r| r.name == "feat/x"));
    assert_eq!(
        rename_branch(&dir, "feat/x", "feat/y").unwrap().kind,
        "done"
    );
    let names: Vec<String> = refs(&dir)
        .unwrap()
        .refs
        .into_iter()
        .map(|r| r.name)
        .collect();
    assert!(names.contains(&"feat/y".to_string()));
    assert!(!names.contains(&"feat/x".to_string()));
    assert_eq!(
        delete_branch(&dir, "feat/y", false, false).unwrap().kind,
        "done"
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn deleting_unmerged_branch_needs_confirmation() {
    let dir = seeded("branch-unmerged");
    create_branch(&dir, "side", None, true).unwrap();
    fs::write(dir.join("side.md"), "x\n").unwrap();
    commit_all(&dir, "side");
    run(&dir, &["checkout", "-q", "main"]).unwrap();

    let blocked_outcome = delete_branch(&dir, "side", false, false).unwrap();
    assert_eq!(blocked_outcome.kind, "blocked");
    assert_eq!(blocked_outcome.code, "git.branch_unmerged");

    let forced = delete_branch(&dir, "side", false, true).unwrap();
    assert_eq!(forced.kind, "done", "{:?}", forced.output);
    let _ = fs::remove_dir_all(&dir);
}

fn conflicted(tag: &str) -> PathBuf {
    let dir = seeded(tag);
    run(&dir, &["checkout", "-q", "-b", "side"]).unwrap();
    fs::write(dir.join("note.md"), "# side\n").unwrap();
    commit_all(&dir, "side");
    run(&dir, &["checkout", "-q", "main"]).unwrap();
    fs::write(dir.join("note.md"), "# main\n").unwrap();
    commit_all(&dir, "main");
    let outcome = merge(&dir, "side").unwrap();
    assert_eq!(outcome.kind, "conflict");
    dir
}

#[test]
fn resolve_both_keeps_both_sides() {
    let dir = conflicted("resolve-both");
    let outcome = resolve(&dir, "note.md", "both").unwrap();
    assert_eq!(outcome.kind, "done", "{:?}", outcome.output);
    let text = fs::read_to_string(dir.join("note.md")).unwrap();
    assert!(text.contains("# main") && text.contains("# side"));
    assert!(status(&dir).unwrap().changes.iter().all(|c| !c.conflicted));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn operation_continue_finishes_merge() {
    let dir = conflicted("merge-continue");
    assert_eq!(resolve(&dir, "note.md", "ours").unwrap().kind, "done");
    let outcome = operation(&dir, "continue").unwrap();
    assert_eq!(outcome.kind, "done", "{:?}", outcome.output);
    assert!(status(&dir).unwrap().operation.is_none());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn rebase_conflict_can_be_aborted() {
    let dir = conflicted("rebase-abort");
    assert_eq!(operation(&dir, "abort").unwrap().kind, "done");
    // 合并已中止，制造一次变基冲突
    run(&dir, &["checkout", "-q", "side"]).unwrap();
    let outcome = rebase(&dir, "main").unwrap();
    assert_eq!(outcome.kind, "conflict");
    let aborted = operation(&dir, "abort").unwrap();
    assert_eq!(aborted.kind, "done", "{:?}", aborted.output);
    let repo_status = status(&dir).unwrap();
    assert!(repo_status.operation.is_none());
    assert_eq!(repo_status.branch, "side");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn reset_hard_returns_to_previous_commit() {
    let dir = seeded("reset");
    fs::write(dir.join("note.md"), "# second\n").unwrap();
    commit_all(&dir, "second");
    let outcome = reset(&dir, "HEAD~1", "hard").unwrap();
    assert_eq!(outcome.kind, "done", "{:?}", outcome.output);
    let text = fs::read_to_string(dir.join("note.md")).unwrap();
    assert!(text.contains("# hi"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn undo_last_commit_keeps_changes_staged() {
    let dir = seeded("undo");
    fs::write(dir.join("note.md"), "# second\n").unwrap();
    commit_all(&dir, "second");
    let outcome = undo_last_commit(&dir).unwrap();
    assert_eq!(outcome.kind, "done", "{:?}", outcome.output);
    let changes = status(&dir).unwrap().changes;
    assert!(changes
        .iter()
        .any(|change| change.path == "note.md" && change.staged == "M"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn nested_vault_paths_are_relative_to_the_vault_root() {
    let outer = sandbox("nested-outer");
    run(&outer, &["init", "-q", "-b", "main"]).unwrap();
    run(&outer, &["config", "user.email", "t@example.com"]).unwrap();
    run(&outer, &["config", "user.name", "Talc"]).unwrap();
    run(&outer, &["config", "commit.gpgsign", "false"]).unwrap();
    fs::write(outer.join("root.md"), "root\n").unwrap();
    run(&outer, &["add", "-A"]).unwrap();
    run(&outer, &["commit", "-q", "-m", "root"]).unwrap();

    let vault = outer.join("blog");
    fs::create_dir_all(&vault).unwrap();
    fs::write(vault.join("note.md"), "# nested\n").unwrap();

    // 库外的改动不算在博客仓库里，库内路径是相对库根的
    fs::write(outer.join("root.md"), "root changed\n").unwrap();
    let changes = status(&vault).unwrap().changes;
    assert_eq!(changes.len(), 1);
    assert_eq!(changes[0].path, "note.md");

    let staged = stage(&vault, &["note.md".to_string()]).unwrap();
    assert_eq!(staged.kind, "done", "{:?}", staged.output);
    let diff = diff_parsed(&vault, Some("note.md"), true, None).unwrap();
    assert_eq!(diff.files.len(), 1);
    assert_eq!(diff.files[0].new_path, "note.md");
    assert_eq!(
        file_baseline(&vault, "note.md").unwrap().as_deref(),
        Some("# nested\n")
    );

    let committed = commit(&vault, "add note", false, false).unwrap();
    assert_eq!(committed.kind, "done", "{:?}", committed.output);
    assert!(status(&vault).unwrap().changes.is_empty());
    assert!(refs(&vault).unwrap().refs.iter().any(|item| item.is_head));

    // 提交详情按仓库范围展示：库外文件也能看到，并且能打开它的提交差异
    let first = crate::exec::rev_parse(&vault, "HEAD~1").unwrap();
    let detail = commit_detail(&vault, &first).unwrap();
    let paths: Vec<String> = detail.files.iter().map(|file| file.path.clone()).collect();
    assert!(paths.contains(&"root.md".to_string()), "{paths:?}");
    let shown = diff_parsed(&vault, Some("root.md"), false, Some(&first)).unwrap();
    assert_eq!(shown.files.len(), 1);
    assert_eq!(shown.files[0].new_path, "root.md");
    let latest = crate::exec::rev_parse(&vault, "HEAD").unwrap();
    let latest_detail = commit_detail(&vault, &latest).unwrap();
    assert_eq!(latest_detail.files[0].path, "blog/note.md");

    // 未跟踪文件丢弃进库的回收站
    fs::write(vault.join("fresh.md"), "x\n").unwrap();
    let discarded = discard(&vault, &vault, &["fresh.md".to_string()]).unwrap();
    assert_eq!(discarded.kind, "done", "{:?}", discarded.output);
    assert!(!vault.join("fresh.md").exists());
    assert_eq!(talc_vault::list_trash(&vault).unwrap().len(), 1);
    let _ = fs::remove_dir_all(&outer);
}

#[test]
fn stage_hunk_moves_one_hunk_to_the_index_and_back() {
    let dir = seeded("partial");
    let mut body = String::new();
    for index in 1..=20 {
        body.push_str(&format!("line {index}\n"));
    }
    fs::write(dir.join("note.md"), &body).unwrap();
    commit_all(&dir, "long file");

    // 两处相距足够远，形成两个 hunk
    let changed = body
        .replace("line 2\n", "line 2 changed\n")
        .replace("line 19\n", "line 19 changed\n");
    fs::write(dir.join("note.md"), &changed).unwrap();
    assert_eq!(
        diff_parsed(&dir, Some("note.md"), false, None)
            .unwrap()
            .files[0]
            .hunks
            .len(),
        2
    );

    let staged = stage_hunk(&dir, "note.md", 0, false).unwrap();
    assert_eq!(staged.kind, "done", "{:?}", staged.output);
    let staged_diff = diff_parsed(&dir, Some("note.md"), true, None).unwrap();
    assert_eq!(staged_diff.files[0].hunks.len(), 1);
    assert!(staged_diff.files[0].hunks[0]
        .lines
        .iter()
        .any(|line| line.text.contains("line 2 changed")));
    let unstaged_diff = diff_parsed(&dir, Some("note.md"), false, None).unwrap();
    assert_eq!(unstaged_diff.files[0].hunks.len(), 1);
    assert!(unstaged_diff.files[0].hunks[0]
        .lines
        .iter()
        .any(|line| line.text.contains("line 19 changed")));

    // 反向：把已暂存的这个 hunk 取消暂存
    let unstaged = stage_hunk(&dir, "note.md", 0, true).unwrap();
    assert_eq!(unstaged.kind, "done", "{:?}", unstaged.output);
    let after = status(&dir).unwrap();
    let change = after
        .changes
        .iter()
        .find(|item| item.path == "note.md")
        .unwrap();
    assert_eq!(change.staged, "");
    assert_eq!(change.worktree, "M");
    let stale = stage_hunk(&dir, "note.md", 9, false).unwrap();
    assert_eq!(stale.kind, "blocked");
    assert_eq!(stale.code, "git.patch_stale");
    let _ = fs::remove_dir_all(&dir);
}

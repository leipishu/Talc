//! Git 行为测试。用临时仓库跑真实 `git`，不 mock 进程。

#![allow(clippy::unwrap_used)]

use std::fs;

use super::*;

use crate::branch::conflicted_paths;
use crate::diff_text::diff_cli;
use crate::exec::{rev_parse, run};
use crate::history::log_cli;
use crate::status::status_cli;

fn sandbox(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-git-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn seeded(tag: &str) -> std::path::PathBuf {
    let dir = sandbox(tag);
    run(&dir, &["init", "-q"]).unwrap();
    run(&dir, &["config", "user.email", "t@example.com"]).unwrap();
    run(&dir, &["config", "user.name", "Talc"]).unwrap();
    run(&dir, &["config", "commit.gpgsign", "false"]).unwrap();
    fs::write(dir.join("note.md"), "# hi\n").unwrap();
    run(&dir, &["add", "-A"]).unwrap();
    run(&dir, &["commit", "-q", "-m", "init"]).unwrap();
    dir
}

#[test]
fn lists_uninitialized_submodules() {
    let root = sandbox("submodule-root");
    run(&root, &["init", "-q"]).unwrap();
    run(&root, &["config", "user.email", "t@example.com"]).unwrap();
    run(&root, &["config", "user.name", "Talc"]).unwrap();
    run(&root, &["config", "commit.gpgsign", "false"]).unwrap();
    let child = seeded("submodule-child");
    let oid = rev_parse(&child, "HEAD").unwrap();
    let url = child.to_string_lossy().replace('\\', "/");
    fs::write(
        root.join(".gitmodules"),
        format!("[submodule \"site\"]\n\tpath = site\n\turl = {url}\n"),
    )
    .unwrap();
    run(&root, &["add", ".gitmodules"]).unwrap();
    run(
        &root,
        &[
            "update-index",
            "--add",
            "--cacheinfo",
            &format!("160000,{oid},site"),
        ],
    )
    .unwrap();
    run(&root, &["commit", "-q", "-m", "add submodule"]).unwrap();

    let repo = status(&root).unwrap();
    let info = repo
        .submodules
        .iter()
        .find(|item| item.path == "site")
        .unwrap();
    assert_eq!(info.name, "site");
    assert_eq!(info.recorded, &oid[..7]);
    assert!(!info.initialized);
    assert!(!info.dirty);
    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&child);
}

#[test]
fn reports_failure_outside_repository() {
    // 本地测试环境把 TEMP 放在工作区里（受限令牌只能写工作区），那里本身就在仓库内；
    // 用系统目录作为"仓库外"的样本，非 Windows 仍用临时目录。
    let (dir, owned) = match std::env::var_os("SystemRoot") {
        Some(root) => (std::path::PathBuf::from(root), false),
        None => (sandbox("plain"), true),
    };
    let error = status(&dir).unwrap_err();
    assert_eq!(error.code, "git.not_a_repo");
    if owned {
        let _ = fs::remove_dir_all(&dir);
    }
}

#[test]
fn lists_untracked_files() {
    let dir = sandbox("repo");
    run(&dir, &["init", "-q"]).unwrap();
    fs::write(dir.join("note.md"), "# hi\n").unwrap();

    let repo = status(&dir).unwrap();
    assert!(repo.changes.iter().any(|change| change.path == "note.md"));
    assert_eq!(repo.changes[0].code, "??");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn splits_staged_and_worktree_columns() {
    let dir = seeded("columns");
    fs::write(dir.join("note.md"), "# hi\nmore\n").unwrap();
    stage(&dir, &["note.md".to_string()]).unwrap();

    let repo = status(&dir).unwrap();
    let change = repo
        .changes
        .iter()
        .find(|item| item.path == "note.md")
        .unwrap();
    assert_eq!(change.staged, "M");
    assert_eq!(change.worktree, "");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn diffs_worktree_and_untracked() {
    let dir = seeded("diff");
    fs::write(dir.join("note.md"), "# hi\nchanged\n").unwrap();
    let patch = diff(&dir, Some("note.md"), false, None).unwrap();
    assert!(patch.contains("+changed"));

    let parsed = diff_parsed(&dir, Some("note.md"), false, None).unwrap();
    assert_eq!(parsed.add, 1);

    fs::write(dir.join("fresh.md"), "a\nb\n").unwrap();
    let added = diff(&dir, Some("fresh.md"), false, None).unwrap();
    assert!(added.contains("+a") && added.contains("+b"));
    let _ = fs::remove_dir_all(&dir);
}

/// 干净文件、已全部暂存的文件 diff 为空：不能被当成未跟踪文件补成全新增。
#[test]
fn clean_and_staged_files_do_not_look_added() {
    let dir = seeded("clean-diff");
    let patch = diff(&dir, Some("note.md"), false, None).unwrap();
    assert!(patch.trim().is_empty(), "干净文件不该被当成新增：{patch}");
    assert!(diff_parsed(&dir, Some("note.md"), false, None)
        .unwrap()
        .files
        .is_empty());
    assert!(diff_cli(&dir, Some("note.md"), false, None)
        .unwrap()
        .trim()
        .is_empty());

    fs::write(dir.join("note.md"), "# hi\nmore\n").unwrap();
    run(&dir, &["add", "-A"]).unwrap();
    let staged = diff(&dir, Some("note.md"), false, None).unwrap();
    assert!(
        staged.trim().is_empty(),
        "已暂存改动不该按未跟踪文件全量新增：{staged}"
    );

    let _ = fs::remove_dir_all(&dir);
}

/// 行标的基线取 index 里那一份：暂存过的内容算基线，未跟踪文件没有基线。
#[test]
fn baseline_reads_the_index_copy() {
    let dir = seeded("baseline");
    assert_eq!(
        file_baseline(&dir, "note.md").unwrap().as_deref(),
        Some("# hi\n")
    );

    // 工作区改了但没暂存：基线仍是 index 里那一份
    fs::write(dir.join("note.md"), "# hi\nedit\n").unwrap();
    assert_eq!(
        file_baseline(&dir, "note.md").unwrap().as_deref(),
        Some("# hi\n")
    );

    // 暂存之后基线跟着走
    stage(&dir, &["note.md".to_string()]).unwrap();
    assert_eq!(
        file_baseline(&dir, "note.md").unwrap().as_deref(),
        Some("# hi\nedit\n")
    );

    // 未跟踪文件：基线是空文本（整篇算新增），不是「没有基线」
    fs::write(dir.join("fresh.md"), "a\n").unwrap();
    assert_eq!(
        file_baseline(&dir, "fresh.md").unwrap().as_deref(),
        Some("")
    );

    // 被忽略的文件不画
    fs::write(dir.join(".gitignore"), "ignored.md\n").unwrap();
    fs::write(dir.join("ignored.md"), "x\n").unwrap();
    assert!(file_baseline(&dir, "ignored.md").unwrap().is_none());

    // 子目录里的路径是 `/` 分隔的仓库相对路径
    fs::create_dir_all(dir.join("sub")).unwrap();
    fs::write(dir.join("sub/inner.md"), "deep\n").unwrap();
    run(&dir, &["add", "-A"]).unwrap();
    assert_eq!(
        file_baseline(&dir, "sub/inner.md").unwrap().as_deref(),
        Some("deep\n")
    );

    // 不在仓库里也不报错：色条是装饰，取不到就不画
    let plain = sandbox("baseline-plain");
    assert!(file_baseline(&plain, "note.md").unwrap().is_none());

    let _ = fs::remove_dir_all(&dir);
    let _ = fs::remove_dir_all(&plain);
}

#[test]
fn unstage_and_discard_restore_state() {
    let dir = seeded("discard");
    fs::write(dir.join("note.md"), "# hi\nedit\n").unwrap();
    stage(&dir, &["note.md".to_string()]).unwrap();
    unstage(&dir, &["note.md".to_string()]).unwrap();
    discard(&dir, &dir, &["note.md".to_string()]).unwrap();
    // checkout 会按 core.autocrlf 还原换行，只比较内容
    let restored = fs::read_to_string(dir.join("note.md")).unwrap();
    assert!(restored.contains("# hi") && !restored.contains("edit"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn rejects_empty_commit_message() {
    let dir = sandbox("empty");
    run(&dir, &["init", "-q"]).unwrap();
    assert_eq!(
        commit(&dir, "  ", false, false).unwrap_err().code,
        "git.empty_message"
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn log_cache_matches_uncached() {
    let dir = seeded("cache");
    let direct = log(&dir, 10, 0).unwrap();
    let first = log_cached(&dir, 10, 0).unwrap();
    let second = log_cached(&dir, 10, 0).unwrap();
    assert_eq!(direct.len(), first.len());
    assert_eq!(first[0].hash, second[0].hash);
    assert_eq!(first[0].subject, "init");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn commit_detail_lists_files() {
    let dir = seeded("detail");
    fs::write(dir.join("note.md"), "# hi\nmore\n").unwrap();
    commit(&dir, "second", false, true).unwrap();
    let head = rev_parse(&dir, "HEAD").unwrap();
    let detail = commit_detail(&dir, &head).unwrap();
    assert_eq!(detail.subject, "second");
    assert_eq!(detail.files.len(), 1);
    assert_eq!(detail.files[0].status, "M");
    assert_eq!(detail.files[0].add, 1);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn refs_report_current_branch_by_name() {
    let dir = seeded("branches");
    let snapshot = refs(&dir).unwrap();
    let current = snapshot.refs.iter().find(|item| item.is_head).unwrap();
    assert_eq!(current.kind, "local");
    assert!(
        !current.name.starts_with(&current.short),
        "name 是分支名，不是提交哈希"
    );
    assert_eq!(current.target, rev_parse(&dir, "HEAD").unwrap());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn merge_conflict_is_reported_not_thrown() {
    let dir = seeded("merge");
    run(&dir, &["checkout", "-q", "-b", "side"]).unwrap();
    fs::write(dir.join("note.md"), "# side\n").unwrap();
    commit(&dir, "side", false, true).unwrap();
    run(&dir, &["checkout", "-q", "-"]).unwrap();
    fs::write(dir.join("note.md"), "# main\n").unwrap();
    commit(&dir, "main", false, true).unwrap();

    let outcome = merge(&dir, "side").unwrap();
    assert_eq!(outcome.kind, "conflict");
    assert_eq!(outcome.conflicts, vec!["note.md".to_string()]);

    let resolved = resolve(&dir, "note.md", "ours").unwrap();
    assert_eq!(resolved.kind, "done");
    assert!(conflicted_paths(&dir).is_empty());
    // 冲突解决并暂存后，普通提交即可收尾合并（界面曾经在这里卡死）
    let finished = commit(&dir, "merge side", false, false).unwrap();
    assert_eq!(finished.kind, "done");
    assert!(status(&dir).unwrap().operation.is_none());
    let _ = fs::remove_dir_all(&dir);
}

/// 混合改动（工作区修改、暂存新增、重命名、未跟踪、删除）下，
/// libgit2 给出的两列状态必须和 porcelain 完全一致。
fn messy(tag: &str) -> std::path::PathBuf {
    let dir = seeded(tag);
    fs::write(dir.join("old.md"), "# old\n").unwrap();
    commit(&dir, "old", false, true).unwrap();

    fs::write(dir.join("note.md"), "# hi\nedited\n").unwrap();
    fs::write(dir.join("staged.md"), "a\n").unwrap();
    run(&dir, &["add", "staged.md"]).unwrap();
    run(&dir, &["mv", "old.md", "new.md"]).unwrap();
    fs::write(dir.join("loose.md"), "b\n").unwrap();
    dir
}

#[test]
fn fast_status_matches_porcelain() {
    let dir = messy("parity-status");
    let expected = status_cli(&dir).unwrap();
    let actual = fast::status(&dir).unwrap();

    let mut want: Vec<(String, String)> = expected
        .changes
        .iter()
        .map(|change| (change.path.clone(), change.code.clone()))
        .collect();
    let mut got: Vec<(String, String)> = actual
        .changes
        .iter()
        .map(|change| (change.path.clone(), change.code.clone()))
        .collect();
    want.sort();
    got.sort();

    assert_eq!(want, got);
    assert_eq!(expected.branch, actual.branch);
    assert_eq!(expected.conflicted, actual.conflicted);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn fast_log_matches_cli() {
    let dir = messy("parity-log");
    let expected = log_cli(&dir, 10, 0).unwrap();
    let actual = fast::log(&dir, 10, 0).unwrap();

    let want: Vec<&str> = expected.iter().map(|commit| commit.hash.as_str()).collect();
    let got: Vec<&str> = actual.iter().map(|commit| commit.hash.as_str()).collect();
    assert_eq!(want, got);
    assert_eq!(expected[0].subject, actual[0].subject);
    assert_eq!(expected[0].author, actual[0].author);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn fast_diff_matches_cli() {
    let dir = messy("parity-diff");
    let expected = diff_cli(&dir, Some("note.md"), false, None).unwrap();
    let actual = fast::diff(&dir, Some("note.md"), false, None).unwrap();

    // 头部行（index 行、文件模式行）两边写法不同，只比正文改动
    let changes = |patch: &str| -> Vec<String> {
        patch
            .lines()
            .filter(|line| line.starts_with('+') || line.starts_with('-'))
            .filter(|line| !line.starts_with("+++") && !line.starts_with("---"))
            .map(str::to_string)
            .collect()
    };
    assert_eq!(changes(&expected), changes(&actual));

    // 暂存区 vs HEAD
    let staged_expected = diff_cli(&dir, Some("staged.md"), true, None).unwrap();
    let staged_actual = fast::diff(&dir, Some("staged.md"), true, None).unwrap();
    assert_eq!(changes(&staged_expected), changes(&staged_actual));

    // 指定提交：`git show <hash> --format=` 等价于与第一父提交比较
    let head = rev_parse(&dir, "HEAD").unwrap();
    let commit_expected = diff_cli(&dir, None, false, Some(&head)).unwrap();
    let commit_actual = fast::diff(&dir, None, false, Some(&head)).unwrap();
    assert_eq!(changes(&commit_expected), changes(&commit_actual));

    // 未跟踪文件没有 diff，两边都要合成一份全新增的补丁
    let added = fast::diff(&dir, Some("loose.md"), false, None).unwrap();
    assert!(added.contains("+b"));
    let _ = fs::remove_dir_all(&dir);
}

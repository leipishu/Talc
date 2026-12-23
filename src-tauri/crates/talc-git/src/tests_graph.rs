//! 提交图测试：lane 状态机纯逻辑 + 真实仓库上的范围、分页、缓存失效。

#![allow(clippy::unwrap_used)]

use std::fs;
use std::path::{Path, PathBuf};

use super::graph::Lanes;
use super::*;
use crate::exec::run;

fn parents(items: &[&str]) -> Vec<String> {
    items.iter().map(|item| item.to_string()).collect()
}

#[test]
fn linear_history_stays_in_lane_zero() {
    let mut lanes = Lanes::new();
    let a = lanes.step("a", &parents(&["b"]));
    assert_eq!(
        (a.lane, a.from_above, a.through.len(), a.edges.len()),
        (0, false, 0, 0)
    );
    let b = lanes.step("b", &parents(&["c"]));
    assert_eq!(b.lane, 0);
    assert!(b.from_above, "上一行已经在等 b");
    assert_eq!(b.color, a.color, "首父接替当前列时颜色不变");
    assert!(b.through.is_empty(), "只有一列且就在节点列上");
    let c = lanes.step("c", &[]);
    assert_eq!(c.lane, 0);
    assert!(c.through.is_empty(), "根提交之后没有活跃列");
    assert!(c.edges.is_empty());
}

#[test]
fn merge_opens_a_second_lane_and_duplicates_converge_at_the_base() {
    let mut lanes = Lanes::new();
    // m 合并 a、b；a、b 同父 c
    let m = lanes.step("m", &parents(&["a", "b"]));
    assert_eq!(m.lane, 0);
    assert_eq!(m.edges.len(), 1, "首父走节点列竖线，只有第二父画连线");
    assert_eq!(m.edges[0].0, 1);
    assert_ne!(m.color, m.edges[0].1, "两条并行线颜色不同");
    assert!(m.through.is_empty(), "新分配的合并父列不在本行上方画竖线");

    let a = lanes.step("a", &parents(&["c"]));
    assert_eq!(a.lane, 0);
    assert_eq!(a.through, vec![(1, 1, m.edges[0].1)], "另一列原样贯穿本行");
    let b = lanes.step("b", &parents(&["c"]));
    assert_eq!(b.lane, 1);
    assert_eq!(b.through, vec![(0, 0, a.color)]);

    // c 同时被第 0、1 列等待：节点落在第 0 列，第 1 列弯入节点
    let c = lanes.step("c", &[]);
    assert_eq!(c.lane, 0);
    assert_eq!(c.joins, vec![(1, b.color)], "重复列在汇合行弯入节点");
    assert!(c.through.is_empty());
}

#[test]
fn octopus_merge_allocates_a_lane_per_parent() {
    let mut lanes = Lanes::new();
    let m = lanes.step("m", &parents(&["a", "b", "c"]));
    assert_eq!(m.lane, 0);
    assert_eq!(m.edges.len(), 2, "首父之外的每个父提交各占一列");
    assert_eq!((m.edges[0].0, m.edges[1].0), (1, 2));
    assert!(m.through.is_empty(), "只有节点所在的第 0 列贯穿本行");
}

#[test]
fn orphan_root_frees_its_lane_for_later_branches() {
    let mut lanes = Lanes::new();
    let x = lanes.step("x", &[]);
    assert_eq!(x.lane, 0);
    let y = lanes.step("y", &parents(&["z"]));
    assert_eq!(y.lane, 0, "空闲列会被后续分支复用");
    assert!(!y.from_above, "新出现的 tip 上方没有竖线");
}

#[test]
fn lanes_compact_left_after_a_root_in_the_middle() {
    let mut lanes = Lanes::new();
    // m 合并 a、b：输出列 [a(0), b(1)]
    let m = lanes.step("m", &parents(&["a", "b"]));
    let b_color = m.edges[0].1;
    // a 是根：第 0 列消失，第 1 列左移到第 0 列
    let a = lanes.step("a", &[]);
    assert_eq!(a.lane, 0);
    assert_eq!(a.through, vec![(1, 0, b_color)], "右侧列整体左移");
    let b = lanes.step("b", &[]);
    assert_eq!(b.lane, 0, "左移后的列继续接替");
    assert!(b.from_above);
}

#[test]
fn first_parent_already_waiting_creates_a_duplicate_lane() {
    let mut lanes = Lanes::new();
    let m = lanes.step("m", &parents(&["a", "b"]));
    let b_color = m.edges[0].1;
    // a 的首父也是 b：b 已经在第 1 列等待，第 0 列接替后出现两条等待 b 的列
    let a = lanes.step("a", &parents(&["b"]));
    assert_eq!(a.lane, 0);
    assert_eq!(a.through, vec![(1, 1, b_color)]);
    let b = lanes.step("b", &parents(&["c"]));
    assert_eq!(b.lane, 0, "节点落在第一条等待 b 的列");
    assert_eq!(b.joins, vec![(1, b_color)], "第二条等待列弯入节点");
    assert_eq!(b.color, a.color);
}

fn sandbox(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-git-graph-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn git(dir: &Path, args: &[&str]) {
    run(dir, args).unwrap();
}

fn write_commit(dir: &Path, file: &str, text: &str, message: &str) {
    fs::write(dir.join(file), text).unwrap();
    git(dir, &["add", "-A"]);
    git(dir, &["commit", "-q", "-m", message]);
}

/// main: base → main work；side: base → side work（尚未合并）。
fn branched(tag: &str) -> PathBuf {
    let dir = sandbox(tag);
    git(&dir, &["init", "-q", "-b", "main"]);
    git(&dir, &["config", "user.email", "t@example.com"]);
    git(&dir, &["config", "user.name", "Talc"]);
    git(&dir, &["config", "commit.gpgsign", "false"]);
    write_commit(&dir, "base.md", "base\n", "base");
    git(&dir, &["checkout", "-q", "-b", "side"]);
    write_commit(&dir, "side.md", "side\n", "side work");
    git(&dir, &["checkout", "-q", "main"]);
    write_commit(&dir, "main.md", "main\n", "main work");
    dir
}

fn query(scope: &str, name: Option<&str>, offset: u32, limit: u32) -> CommitGraphQuery {
    CommitGraphQuery {
        scope: scope.to_string(),
        name: name.map(str::to_string),
        base: None,
        offset,
        limit,
    }
}

fn subjects(page: &GraphPage) -> Vec<String> {
    page.rows
        .iter()
        .map(|row| row.commit.subject.clone())
        .collect()
}

#[test]
fn scopes_choose_which_branches_are_walked() {
    let dir = branched("scopes");
    let all = graph_page(&dir, &query("all", None, 0, 50)).unwrap();
    let all_subjects = subjects(&all);
    assert!(all_subjects.contains(&"side work".to_string()));
    assert!(all_subjects.contains(&"main work".to_string()));
    assert!(all.complete);

    let head = graph_page(&dir, &query("head", None, 0, 50)).unwrap();
    let head_subjects = subjects(&head);
    assert!(head_subjects.contains(&"main work".to_string()));
    assert!(
        !head_subjects.contains(&"side work".to_string()),
        "只走 HEAD 看不到旁支"
    );

    let side = graph_page(&dir, &query("branch", Some("side"), 0, 50)).unwrap();
    let side_subjects = subjects(&side);
    assert!(side_subjects.contains(&"side work".to_string()));
    assert!(!side_subjects.contains(&"main work".to_string()));

    let ranged = graph_page(
        &dir,
        &CommitGraphQuery {
            scope: "range".to_string(),
            name: Some("side".to_string()),
            base: Some("main".to_string()),
            offset: 0,
            limit: 50,
        },
    )
    .unwrap();
    assert_eq!(subjects(&ranged), vec!["side work".to_string()]);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn merge_commit_shows_two_edges_and_head_label() {
    let dir = branched("merge");
    git(&dir, &["merge", "--no-edit", "side"]);

    let page = graph_page(&dir, &query("all", None, 0, 50)).unwrap();
    let merge_row = &page.rows[0];
    assert_eq!(
        merge_row.edges.len(),
        1,
        "合并提交的第二个父提交连向第 1 列"
    );
    assert_eq!(merge_row.edges[0].to, 1);
    assert!(merge_row.commit.labels.iter().any(|label| label.is_head));
    let side_row = page
        .rows
        .iter()
        .find(|row| row.commit.subject == "side work")
        .unwrap();
    assert_eq!(side_row.lane, 1);
    let base_row = page
        .rows
        .iter()
        .find(|row| row.commit.subject == "base")
        .unwrap();
    assert_eq!(base_row.lane, 0);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn pagination_matches_a_single_full_query() {
    let dir = branched("paging");
    git(&dir, &["merge", "--no-edit", "side"]);
    let full = graph_page(&dir, &query("all", None, 0, 50)).unwrap();
    assert_eq!(full.rows.len(), 4);

    let first = graph_page(&dir, &query("all", None, 0, 2)).unwrap();
    assert_eq!(first.rows.len(), 2);
    assert_eq!(first.next_offset, Some(2));
    assert!(!first.complete);

    let second = graph_page(&dir, &query("all", None, 2, 2)).unwrap();
    assert_eq!(second.rows.len(), 2);
    assert!(second.complete);
    assert_eq!(second.next_offset, None);

    let hashes = |page: &GraphPage| -> Vec<String> {
        page.rows
            .iter()
            .map(|row| row.commit.hash.clone())
            .collect()
    };
    let mut joined = hashes(&first);
    joined.extend(hashes(&second));
    assert_eq!(joined, hashes(&full));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn creating_a_branch_refreshes_labels_and_cache() {
    let dir = branched("fingerprint");
    let before = graph_page(&dir, &query("all", None, 0, 50)).unwrap();
    let has_beta = |page: &GraphPage| -> bool {
        page.rows
            .iter()
            .any(|row| row.commit.labels.iter().any(|label| label.name == "beta"))
    };
    assert!(!has_beta(&before));

    git(&dir, &["branch", "beta", "side"]);
    let after = graph_page(&dir, &query("all", None, 0, 50)).unwrap();
    assert!(has_beta(&after), "新分支不改变 HEAD，但图必须跟着刷新");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn empty_repository_returns_empty_page() {
    let dir = sandbox("empty");
    git(&dir, &["init", "-q", "-b", "main"]);
    let page = graph_page(&dir, &query("all", None, 0, 50)).unwrap();
    assert!(page.rows.is_empty());
    assert!(page.complete);
    let _ = fs::remove_dir_all(&dir);
}

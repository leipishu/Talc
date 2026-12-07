#![allow(clippy::unwrap_used)]

use super::*;
use std::fs;

fn sandbox(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-search-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn write(dir: &Path, name: &str, text: &str) {
    let path = dir.join(name);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(path, text).unwrap();
}

const RUST: &str = "---\ntitle: 用 Rust 写博客\ndate: 2026-03-01\ntags: [rust, web]\n---\n\n\
正文第一行。\n这里提到了 Tauri 与前端。\n";

const OLD: &str = "---\ntitle: 旧文\ndate: 2024-08-09\ndraft: true\n---\n\n\
Rust 也是这篇的主题。\n";

fn repo(tag: &str) -> std::path::PathBuf {
    let dir = sandbox(tag);
    write(&dir, "content/posts/rust.md", RUST);
    write(&dir, "content/posts/old.md", OLD);
    write(
        &dir,
        "content/about.md",
        "---\ntitle: 关于\n---\n\n联系方式。\n",
    );
    dir
}

#[test]
fn searches_title_body_and_tags() {
    let dir = repo("body");
    // 标题
    let hit = search_articles(&dir, "博客", 20);
    assert_eq!(hit.hits[0].path, "content/posts/rust.md");
    assert_eq!(hit.hits[0].line, 0);
    // 正文：要带行号，行号是整篇文档里的行号（front-matter 占 5 行）
    let hit = search_articles(&dir, "Tauri", 20);
    assert_eq!(hit.hits.len(), 1);
    assert_eq!(hit.hits[0].line, 8);
    assert!(hit.hits[0].snippet.contains("Tauri"));
    // 标签
    let hit = search_articles(&dir, "web", 20);
    assert_eq!(hit.hits.len(), 1);
    assert_eq!(hit.hits[0].field.as_deref(), Some("tags"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn filters_front_matter_fields() {
    let dir = repo("fields");
    let hit = search_articles(&dir, "date:2026", 20);
    assert_eq!(hit.hits.len(), 1);
    assert_eq!(hit.hits[0].title, "用 Rust 写博客");

    let hit = search_articles(&dir, "draft:true", 20);
    assert_eq!(hit.hits.len(), 1);
    assert_eq!(hit.hits[0].title, "旧文");

    let hit = search_articles(&dir, "kind:page", 20);
    assert_eq!(hit.hits.len(), 1);
    assert_eq!(hit.hits[0].path, "content/about.md");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn combines_terms_and_negation() {
    let dir = repo("terms");
    // 两篇正文都有 Rust，只有一篇是 2026 年的
    let hit = search_articles(&dir, "rust date:2026", 20);
    assert_eq!(hit.total, 1);
    assert_eq!(hit.hits[0].title, "用 Rust 写博客");
    // 排除草稿
    let hit = search_articles(&dir, "rust -draft:true", 20);
    assert_eq!(hit.total, 1);
    // 只有排除词：命中的是"满足条件"的全部，没有可指的行就用标题占位
    let hit = search_articles(&dir, "-draft:true", 20);
    assert_eq!(hit.total, 2);
    assert!(hit
        .hits
        .iter()
        .all(|hit| hit.line == 0 && !hit.snippet.is_empty()));
    // 空查询不返回全部
    assert_eq!(search_articles(&dir, "   ", 20).total, 0);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn reports_total_scanned_and_truncation() {
    let dir = repo("limit");
    let hit = search_articles(&dir, "rust", 1);
    assert_eq!(hit.total, 2);
    assert_eq!(hit.hits.len(), 1);
    assert!(hit.truncated);
    assert_eq!(hit.scanned, 3);
    let _ = fs::remove_dir_all(&dir);
}

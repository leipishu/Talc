#![allow(clippy::unwrap_used)]

use super::*;
use std::fs;

fn sandbox(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-articles-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("source/_posts")).unwrap();
    fs::write(dir.join("_config.yml"), "title: x\n").unwrap();
    dir
}

#[test]
fn reads_front_matter_fields() {
    let dir = sandbox("fields");
    fs::write(
        dir.join("source/_posts/a.md"),
        "---\ntitle: 第一篇\ndate: 2026-11-30\ndraft: true\ntags: [工具, 写作]\n---\n\n正文\n",
    )
    .unwrap();

    let list = list_articles(&dir);
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].title, "第一篇");
    assert!(list[0].draft);
    assert_eq!(list[0].tags, vec!["工具", "写作"]);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn falls_back_to_first_heading() {
    let dir = sandbox("heading");
    fs::write(dir.join("source/_posts/b.md"), "# 从标题取\n\n正文\n").unwrap();

    let list = list_articles(&dir);
    assert_eq!(list[0].title, "从标题取");
    assert!(!list[0].draft);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn separates_repo_docs_and_pages_from_posts() {
    let dir = sandbox("kinds");
    fs::write(dir.join("README.md"), "# 仓库说明\n\n用法见下。\n").unwrap();
    fs::write(
        dir.join("source/_posts/about.md"),
        "---\ntitle: 关于\n---\n\n我是谁。\n",
    )
    .unwrap();
    fs::write(
        dir.join("source/_posts/hello.md"),
        "---\ntitle: 你好\ndate: 2026-01-01\ntags: [a]\n---\n\n正文很长很长。\n",
    )
    .unwrap();

    let list = list_articles(&dir);
    let kinds: Vec<(&str, ArticleKind)> =
        list.iter().map(|a| (a.title.as_str(), a.kind)).collect();
    assert!(kinds
        .iter()
        .any(|(t, k)| *t == "你好" && *k == ArticleKind::Post));
    assert!(kinds.iter().any(|(_, k)| *k == ArticleKind::Meta));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn notes_directory_is_a_page_not_repo_file() {
    let dir = std::env::temp_dir().join(format!("talc-notes-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("content/notes")).unwrap();
    fs::write(dir.join("hugo.toml"), "").unwrap();
    fs::write(
        dir.join("content/notes/moment.md"),
        "---\ntitle: 一条动态\n---\n\n今天修好了表格。\n",
    )
    .unwrap();

    let list = list_articles(&dir);
    let found = list.iter().find(|a| a.title == "一条动态").unwrap();
    assert_eq!(found.kind, ArticleKind::Page);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn sorts_newest_first() {
    let dir = sandbox("sort");
    fs::write(
        dir.join("source/_posts/old.md"),
        "---\ntitle: 旧\ndate: 2026-01-01\n---\n",
    )
    .unwrap();
    fs::write(
        dir.join("source/_posts/new.md"),
        "---\ntitle: 新\ndate: 2026-11-30\n---\n",
    )
    .unwrap();

    let list = list_articles(&dir);
    assert_eq!(list[0].title, "新");
    let _ = fs::remove_dir_all(&dir);
}

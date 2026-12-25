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

fn empty(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-articles-{tag}-{}", std::process::id()));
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

fn kind_of(list: &[Article], path: &str) -> Option<ArticleKind> {
    list.iter()
        .find(|item| item.path == path)
        .map(|item| item.kind)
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
    let kinds: Vec<(&str, ArticleKind)> = list.iter().map(|a| (a.title.as_str(), a.kind)).collect();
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
fn vitepress_docs_pages_are_pages_and_repo_docs_are_meta() {
    let dir = empty("vitepress-docs");
    write(
        &dir,
        ".vitepress/config.ts",
        "export default defineConfig({ srcExclude: [\"README.md\", \"docs/**\"] });\n",
    );
    write(&dir, "README.md", "# 官网说明\n\n内部说明。\n");
    write(&dir, "docs/ops.md", "# 部署手册\n\n内部操作手册。\n");
    write(
        &dir,
        "index.md",
        "---\nlayout: home\ntitle: 首页\n---\n\n<HomePage />\n",
    );
    write(
        &dir,
        "changelog.md",
        "---\ntitle: 更新日志\ndescription: 历史版本\n---\n\n<ChangelogView />\n",
    );
    write(&dir, "guide/index.md", "# 快速上手\n\n正文。\n");
    write(&dir, "guide/faq.md", "# 常见问题\n\n正文。\n");
    write(&dir, "en/guide/index.md", "# Quick start\n\nBody.\n");
    write(&dir, "modes/notes.md", "# 笔记模式\n\n正文。\n");
    write(&dir, "en/changelog.md", "# Changelog\n\nBody.\n");

    let list = list_articles(&dir);
    assert_eq!(kind_of(&list, "README.md"), Some(ArticleKind::Meta));
    assert_eq!(kind_of(&list, "docs/ops.md"), Some(ArticleKind::Meta));
    for page in [
        "index.md",
        "changelog.md",
        "guide/index.md",
        "guide/faq.md",
        "en/guide/index.md",
        "modes/notes.md",
        "en/changelog.md",
    ] {
        assert_eq!(
            kind_of(&list, page),
            Some(ArticleKind::Page),
            "{page} 应该是页面"
        );
    }
    assert!(list.iter().all(|item| item.kind != ArticleKind::Post));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn hugo_directory_semantics_win_over_file_names() {
    let dir = empty("hugo-dirs");
    write(&dir, "hugo.toml", "");
    write(&dir, "README.md", "# 仓库\n");
    write(
        &dir,
        "content/about.md",
        "---\ntitle: 关于\n---\n\n我是谁。\n",
    );
    write(
        &dir,
        "content/posts/about.md",
        "---\ntitle: 关于这个博客\n---\n\n正文。\n",
    );
    write(
        &dir,
        "content/posts/hello/index.md",
        "---\ntitle: 你好\n---\n\n正文。\n",
    );
    write(
        &dir,
        "content/notes/moment.md",
        "---\ntitle: 动态\n---\n\n正文。\n",
    );
    write(
        &dir,
        "content/hello.md",
        "---\ntitle: 独立页\n---\n\n正文。\n",
    );

    let list = list_articles(&dir);
    assert_eq!(kind_of(&list, "README.md"), Some(ArticleKind::Meta));
    assert_eq!(kind_of(&list, "content/about.md"), Some(ArticleKind::Page));
    assert_eq!(
        kind_of(&list, "content/posts/about.md"),
        Some(ArticleKind::Post)
    );
    assert_eq!(
        kind_of(&list, "content/posts/hello/index.md"),
        Some(ArticleKind::Post)
    );
    assert_eq!(
        kind_of(&list, "content/notes/moment.md"),
        Some(ArticleKind::Page)
    );
    assert_eq!(kind_of(&list, "content/hello.md"), Some(ArticleKind::Page));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn docusaurus_blog_is_posts_and_docs_is_pages() {
    let dir = empty("docusaurus-kinds");
    write(&dir, "docusaurus.config.js", "export default {};\n");
    write(&dir, "blog/hello.md", "---\ntitle: Hello\n---\n\n正文。\n");
    write(
        &dir,
        "blog/about.md",
        "---\ntitle: About post\n---\n\n正文。\n",
    );
    write(
        &dir,
        "docs/intro.md",
        "---\ntitle: 开始\nsidebar_position: 1\n---\n\n正文。\n",
    );
    write(&dir, "docs/guide/index.md", "# 指南\n\n正文。\n");
    write(&dir, "README.md", "# Repo\n");

    let list = list_articles(&dir);
    assert_eq!(kind_of(&list, "README.md"), Some(ArticleKind::Meta));
    assert_eq!(kind_of(&list, "blog/hello.md"), Some(ArticleKind::Post));
    assert_eq!(kind_of(&list, "blog/about.md"), Some(ArticleKind::Post));
    assert_eq!(kind_of(&list, "docs/intro.md"), Some(ArticleKind::Page));
    assert_eq!(
        kind_of(&list, "docs/guide/index.md"),
        Some(ArticleKind::Page)
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn vuepress_readme_index_is_a_page() {
    let dir = empty("vuepress-index");
    write(&dir, ".vuepress/config.ts", "export default {};\n");
    write(&dir, "README.md", "---\nhome: true\n---\n\n# Home\n");
    write(&dir, "guide/README.md", "# 指南\n\n正文。\n");

    let list = list_articles(&dir);
    assert_eq!(kind_of(&list, "README.md"), Some(ArticleKind::Page));
    assert_eq!(kind_of(&list, "guide/README.md"), Some(ArticleKind::Page));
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

use super::*;
use std::fs;

fn sandbox(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-sections-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn write(root: &Path, relative: &str, body: &str) {
    let path = root.join(relative);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(path, body).unwrap();
}

#[test]
fn hugo_sections_follow_weight_and_skip_leaf_bundles() {
    let dir = sandbox("hugo");
    write(&dir, "hugo.toml", "");
    write(
        &dir,
        "content/posts/_index.md",
        "---\ntitle: 文章\nweight: 2\n---\n",
    );
    write(
        &dir,
        "content/notes/_index.md",
        "---\ntitle: 笔记\nweight: 1\n---\n",
    );
    write(&dir, "content/posts/a.md", "---\ntitle: A\n---\n");
    write(
        &dir,
        "content/posts/hello/index.md",
        "---\ntitle: Hello\n---\n",
    );

    let sections = list_sections(&dir);
    assert_eq!(sections.len(), 2);
    assert_eq!(sections[0].title, "笔记");
    assert_eq!(sections[0].order, Some(1.0));
    assert_eq!(sections[1].title, "文章");
    assert_eq!(sections[1].dir, "content/posts");
    assert_eq!(sections[1].articles, 1);
    assert_eq!(
        sections[1].source.as_deref(),
        Some("content/posts/_index.md")
    );
    // `hello/` 是 leaf bundle，不是分节
    assert!(sections.iter().all(|item| !item.dir.ends_with("hello")));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn docusaurus_reads_category_yaml() {
    let dir = sandbox("docusaurus");
    write(&dir, "docusaurus.config.js", "");
    write(&dir, "docs/intro.md", "");
    write(
        &dir,
        "docs/guide/_category_.yml",
        "label: 指南\nposition: 1.5\ncollapsed: false\n",
    );
    write(&dir, "docs/guide/a.md", "");

    let sections = list_sections(&dir);
    assert_eq!(sections.len(), 1);
    assert_eq!(sections[0].title, "指南");
    assert_eq!(sections[0].order, Some(1.5));
    assert_eq!(sections[0].articles, 1);
    assert_eq!(
        sections[0].source.as_deref(),
        Some("docs/guide/_category_.yml")
    );

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn hexo_asset_folder_is_not_a_section() {
    let dir = sandbox("hexo");
    write(&dir, "_config.yml", "title: x\n");
    write(&dir, "source/_posts/foo.md", "");
    write(&dir, "source/_posts/foo/index.md", "");

    assert!(list_sections(&dir).is_empty());

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn vitepress_uses_index_page_title() {
    let dir = sandbox("vitepress");
    write(&dir, "docs/.vitepress/config.ts", "");
    write(&dir, "docs/guide/index.md", "---\ntitle: 指南\n---\n");

    let sections = list_sections(&dir);
    assert_eq!(sections.len(), 1);
    assert_eq!(sections[0].title, "指南");
    assert_eq!(sections[0].source.as_deref(), Some("docs/guide/index.md"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn folders_without_titles_sort_by_name_and_keep_depth() {
    let dir = sandbox("depth");
    write(&dir, "hugo.toml", "");
    write(&dir, "content/b/b.md", "");
    write(&dir, "content/a/a.md", "");
    write(&dir, "content/a/inner/c.md", "");

    let sections = list_sections(&dir);
    assert_eq!(sections.len(), 3);
    assert_eq!(sections[0].title, "a");
    assert_eq!(sections[0].depth, 0);
    assert_eq!(sections[1].dir, "content/a/inner");
    assert_eq!(sections[1].depth, 1);
    assert_eq!(sections[2].title, "b");

    let _ = fs::remove_dir_all(&dir);
}

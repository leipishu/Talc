use super::*;
use std::fs;

fn sandbox(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-audit-{tag}-{}", std::process::id()));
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
fn flags_hugo_descriptor_conflicts() {
    let dir = sandbox("conflict");
    write(&dir, "hugo.toml", "");
    write(&dir, "content/posts/_index.md", "---\ntitle: 文章\n---\n");
    write(&dir, "content/posts/index.md", "---\ntitle: 同名\n---\n");

    let issues = check_site(&dir);
    assert_eq!(issues.len(), 1);
    assert_eq!(issues[0].code, "descriptor_conflict");
    assert_eq!(issues[0].path, "content/posts");

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn clean_hugo_repo_has_no_issues() {
    let dir = sandbox("clean");
    write(&dir, "hugo.toml", "");
    write(&dir, "content/posts/_index.md", "---\ntitle: 文章\n---\n");
    write(
        &dir,
        "content/posts/hello/index.md",
        "---\ntitle: 第一篇\n---\n",
    );

    assert!(check_site(&dir).is_empty());

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn flags_undefined_authors_and_tags() {
    let dir = sandbox("refs");
    write(&dir, "docusaurus.config.js", "");
    write(&dir, "blog/authors.yml", "leipishu:\n  name: 雷劈树\n");
    write(&dir, "blog/tags.yml", "releases:\n  label: 发布\n");
    write(
        &dir,
        "blog/2026-12-01-hello.md",
        "---\ntitle: 第一篇\nauthors: [leipishu, ghost]\ntags: [releases, nope]\n---\n",
    );

    let issues = check_site(&dir);
    let codes: Vec<&str> = issues.iter().map(|item| item.code).collect();
    assert!(codes.contains(&"undefined_author"));
    assert!(codes.contains(&"undefined_tag"));

    let author = issues
        .iter()
        .find(|item| item.code == "undefined_author")
        .unwrap();
    assert_eq!(author.detail, "ghost");
    assert_eq!(author.path, "blog/2026-12-01-hello.md");

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn ignores_known_references() {
    let dir = sandbox("known");
    write(&dir, "docusaurus.config.js", "");
    write(&dir, "blog/authors.yml", "leipishu:\n  name: 雷劈树\n");
    write(
        &dir,
        "blog/2026-12-01-hello.md",
        "---\ntitle: 第一篇\nauthors: [leipishu]\n---\n",
    );

    assert!(check_site(&dir).is_empty());

    let _ = fs::remove_dir_all(&dir);
}

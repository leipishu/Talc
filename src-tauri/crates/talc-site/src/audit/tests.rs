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

#[test]
fn flags_taxonomies_that_were_never_declared() {
    let dir = sandbox("taxonomy");
    write(
        &dir,
        "hugo.toml",
        "[taxonomies]\n  tag = \"tags\"\n  category = \"categories\"\n",
    );
    write(
        &dir,
        "content/posts/a.md",
        "---\ntitle: A\ntags: [x]\nseries: [s]\n---\n",
    );

    let issues = check_site(&dir);
    let series = issues
        .iter()
        .find(|item| item.code == "taxonomy_undeclared")
        .unwrap();
    assert_eq!(series.detail, "series");
    assert_eq!(series.path, "content/posts/a.md");
    // tags 声明过了，不该报
    assert!(!issues.iter().any(|item| item.detail == "tags"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn flags_fields_outside_the_astro_schema() {
    let dir = sandbox("schema");
    write(&dir, "astro.config.mjs", "");
    write(
        &dir,
        "src/content.config.ts",
        "const blog = defineCollection({\n  schema: z.object({\n    title: z.string(),\n    pubDate: z.coerce.date(),\n  }),\n});\n",
    );
    write(
        &dir,
        "src/content/blog/a.md",
        "---\ntitle: A\npubDate: 2026-01-01\ncover: /x.png\n---\n",
    );

    let issues = check_site(&dir);
    let unknown = issues
        .iter()
        .find(|item| item.code == "schema_field_unknown")
        .unwrap();
    assert_eq!(unknown.detail, "cover");
    assert!(!issues.iter().any(|item| item.detail == "title"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn flags_sidebar_links_that_point_nowhere() {
    let dir = sandbox("sidebar");
    write(
        &dir,
        "docs/.vitepress/config.ts",
        "export default {\n  themeConfig: {\n    sidebar: [{ text: \"指南\", link: \"/guide/one\" }, { text: \"缺失\", link: \"/guide/missing\" }],\n  },\n};\n",
    );
    write(&dir, "docs/guide/one.md", "---\ntitle: 开始\n---\n");

    let issues = check_site(&dir);
    let missing: Vec<&str> = issues
        .iter()
        .filter(|item| item.code == "sidebar_link_missing")
        .map(|item| item.detail.as_str())
        .collect();
    assert_eq!(missing, vec!["/guide/missing"]);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn flags_missing_and_duplicate_covers() {
    let dir = sandbox("cover-missing");
    write(&dir, "hugo.toml", "");
    let png = [
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, b'I', b'H', b'D', b'R', 0, 0,
        6, 64, 0, 0, 3, 132, 8, 2, 0, 0, 0,
    ];
    fs::create_dir_all(dir.join("static/images/covers")).unwrap();
    fs::write(dir.join("static/images/covers/a.png"), png).unwrap();
    write(
        &dir,
        "content/posts/a.md",
        "---\ntitle: A\ncover: /images/covers/a.png\n---\n",
    );
    write(
        &dir,
        "content/posts/b.md",
        "---\ntitle: B\ncover: /images/covers/a.png\n---\n",
    );
    write(
        &dir,
        "content/posts/c.md",
        "---\ntitle: C\ncover: /images/covers/none.png\n---\n",
    );

    let issues = check_site(&dir);
    assert!(issues
        .iter()
        .any(|item| item.code == "cover_duplicate" && item.path == "static/images/covers/a.png"));
    let missing = issues
        .iter()
        .find(|item| item.code == "cover_missing")
        .unwrap();
    assert_eq!(missing.path, "content/posts/c.md");
    assert_eq!(missing.detail, "/images/covers/none.png");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn flags_remote_cover_forbidden_by_group() {
    let dir = sandbox("cover-remote");
    write(&dir, "hugo.toml", "");
    write(
        &dir,
        "content/posts/a.md",
        "---\ntitle: A\ncover: https://i.example.com/a.jpg\n---\n",
    );
    let mut config = crate::covers::cover_config(&dir);
    config.groups[0].remote_policy = crate::covers::RemotePolicy::Forbid;
    crate::covers::save_cover_config(&dir, &config).unwrap();

    let issues = check_site(&dir);
    let issue = issues
        .iter()
        .find(|item| item.code == "cover_remote_forbidden")
        .unwrap();
    assert_eq!(issue.level, "error");
    assert_eq!(issue.path, "content/posts/a.md");
    assert_eq!(issue.detail, "https://i.example.com/a.jpg");
    let _ = fs::remove_dir_all(&dir);
}

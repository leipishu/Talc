use std::fs;
use std::path::{Path, PathBuf};

use super::config::{load_config, save_config};
use super::*;

pub(super) fn sandbox(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-covers-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

pub(super) fn write(root: &Path, rel: &str, text: &str) {
    let path = root.join(rel);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(path, text).unwrap();
}

fn png_bytes(width: u32, height: u32) -> Vec<u8> {
    let mut out = vec![0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    out.extend_from_slice(&13u32.to_be_bytes());
    out.extend_from_slice(b"IHDR");
    out.extend_from_slice(&width.to_be_bytes());
    out.extend_from_slice(&height.to_be_bytes());
    out.extend_from_slice(&[8, 2, 0, 0, 0]);
    out
}

pub(super) fn write_png(root: &Path, rel: &str, width: u32, height: u32) {
    let path = root.join(rel);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(path, png_bytes(width, height)).unwrap();
}

pub(super) fn hugo_site(tag: &str) -> PathBuf {
    let dir = sandbox(tag);
    write(&dir, "hugo.toml", "baseURL = '/'\n");
    fs::create_dir_all(dir.join("content/posts")).unwrap();
    dir
}

pub(super) fn article<'a>(index: &'a CoverIndex, path: &str) -> &'a ArticleCover {
    index
        .articles
        .iter()
        .find(|item| item.path == path)
        .unwrap()
}

pub(super) fn folder<'a>(index: &'a CoverIndex, path: &str) -> &'a CoverFolderInfo {
    index.folders.iter().find(|item| item.path == path).unwrap()
}

#[test]
fn resolves_explicit_repo_cover_and_maps_site_url() {
    let dir = hugo_site("explicit");
    write_png(&dir, "static/images/covers/tech/a.png", 1600, 900);
    write_png(&dir, "static/images/covers/travel/b.png", 1600, 900);
    write(
        &dir,
        "content/posts/tech-post.md",
        "---\ntitle: 技术文章\ndate: 2026-12-01\ntags: [tech]\ncover: \"/images/covers/tech/a.png\"\n---\n\n正文\n",
    );

    let index = scan_covers(&dir);
    assert_eq!(index.groups.len(), 1);
    assert_eq!(index.groups[0].framework, "hugo");
    assert_eq!(index.groups[0].dirs, vec!["content"]);
    assert_eq!(index.groups[0].cover_fields[0], "cover");

    let item = article(&index, "content/posts/tech-post.md");
    assert_eq!(item.status, CoverStatus::Repo);
    let cover = item.explicit.as_ref().unwrap();
    assert_eq!(cover.kind, CoverKind::Repo);
    assert_eq!(cover.field.as_deref(), Some("cover"));
    assert_eq!(cover.resolved, "static/images/covers/tech/a.png");
    assert_eq!(cover.url.as_deref(), Some("/images/covers/tech/a.png"));
    assert!(cover.exists);
    assert_eq!(cover.width, Some(1600));
    assert_eq!(cover.height, Some(900));
    assert!(cover.bytes.unwrap() > 0);

    let tech = folder(&index, "static/images/covers/tech");
    assert_eq!(tech.url, "/images/covers/tech");
    assert!(tech.exists);
    assert_eq!(tech.images.len(), 1);
    assert_eq!(tech.images[0].url, "/images/covers/tech/a.png");
    assert_eq!(tech.images[0].used_by, vec!["content/posts/tech-post.md"]);

    let travel = folder(&index, "static/images/covers/travel");
    assert_eq!(travel.images.len(), 1);
    assert!(travel.images[0].used_by.is_empty());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn scores_folders_from_tags_and_keywords() {
    let dir = hugo_site("score");
    write_png(&dir, "static/images/covers/tech/a.png", 1600, 900);
    write_png(&dir, "static/images/covers/travel/b.png", 1600, 900);
    write_png(&dir, "static/images/covers/travel/c.png", 1200, 1200);
    write(
        &dir,
        "content/posts/notes/aurora.md",
        "---\ntitle: 冰岛极光\ndate: 2026-12-02\ntags: [旅行]\ndescription: 在极夜里等极光\n---\n\n极光下的旅行记录。\n",
    );

    let mut config = load_config(&dir);
    config.groups[0].folder_keywords.insert(
        "static/images/covers/travel".to_string(),
        vec!["旅行".to_string()],
    );
    save_config(&dir, &config).unwrap();

    let index = scan_covers(&dir);
    let item = article(&index, "content/posts/notes/aurora.md");
    assert_eq!(item.status, CoverStatus::None);
    assert_eq!(
        item.recommended_folder.as_deref(),
        Some("static/images/covers/travel")
    );
    let top = &item.folder_scores[0];
    assert_eq!(top.folder, "static/images/covers/travel");
    assert!(top
        .reasons
        .iter()
        .any(|reason| reason.kind == "tag" && reason.terms.iter().any(|term| term == "旅行")));
    assert!(top.reasons.iter().any(|reason| reason.kind == "keyword"));
    assert!(top.score >= 50);

    assert_eq!(item.candidates.len(), 2);
    assert!(item.candidates[0].path.ends_with("travel/b.png"));
    assert_eq!(item.candidates[0].used_by, 0);
    assert!(item.candidates[0].score > item.candidates[1].score);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn convention_only_applies_to_bundles() {
    let dir = hugo_site("bundle");
    write_png(&dir, "content/posts/hello/cover.png", 1280, 720);
    write(
        &dir,
        "content/posts/hello/index.md",
        "---\ntitle: 资源包文章\n---\n\n正文\n",
    );
    write_png(&dir, "content/posts/cover.png", 1280, 720);
    write(
        &dir,
        "content/posts/plain.md",
        "---\ntitle: 普通文章\n---\n\n正文\n",
    );

    let index = scan_covers(&dir);
    let bundle = article(&index, "content/posts/hello/index.md");
    assert!(bundle.explicit.is_none());
    let cover = bundle.convention.as_ref().unwrap();
    assert_eq!(cover.field, None);
    assert_eq!(cover.resolved, "content/posts/hello/cover.png");
    assert_eq!(bundle.status, CoverStatus::Repo);

    let plain = article(&index, "content/posts/plain.md");
    assert!(plain.convention.is_none());
    assert_eq!(plain.status, CoverStatus::None);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn remote_cover_is_listed_and_keeps_its_field() {
    let dir = sandbox("remote");
    write(&dir, "_config.yml", "title: x\n");
    fs::create_dir_all(dir.join("source/_posts")).unwrap();
    write(
        &dir,
        "source/_posts/a.md",
        "---\ntitle: A\ndate: 2026-01-01\ntags: [x]\ntop_img: https://i.example.com/x.jpg\n---\n\nbody\n",
    );

    let index = scan_covers(&dir);
    assert_eq!(index.groups.len(), 2);
    let item = article(&index, "source/_posts/a.md");
    assert_eq!(item.status, CoverStatus::Remote);
    let cover = item.explicit.as_ref().unwrap();
    assert_eq!(cover.kind, CoverKind::Remote);
    assert_eq!(cover.field.as_deref(), Some("top_img"));
    assert!(!cover.exists);
    assert!(!cover.verified);

    assert_eq!(index.remotes.len(), 1);
    assert_eq!(index.remotes[0].host, "i.example.com");
    assert_eq!(index.remotes[0].used_by, vec!["source/_posts/a.md"]);
    assert!(index
        .folders
        .iter()
        .any(|item| item.path == "source/images/covers"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn missing_and_relative_covers_resolve_against_repo() {
    let dir = hugo_site("relative");
    write(
        &dir,
        "content/posts/missing.md",
        "---\ntitle: 缺图\ncover: /images/covers/none.png\n---\n\n正文\n",
    );
    write_png(&dir, "content/images/cover.png", 800, 450);
    write(
        &dir,
        "content/posts/relative.md",
        "---\ntitle: 相对路径\ncover: ../images/cover.png\n---\n\n正文\n",
    );
    write_png(&dir, "content/posts/local.png", 800, 450);
    write(
        &dir,
        "content/posts/sibling.md",
        "---\ntitle: 同目录\ncover: ./local.png\n---\n\n正文\n",
    );

    let index = scan_covers(&dir);
    let missing = article(&index, "content/posts/missing.md");
    assert_eq!(missing.status, CoverStatus::RepoMissing);
    assert!(!missing.explicit.as_ref().unwrap().exists);

    let relative = article(&index, "content/posts/relative.md");
    assert_eq!(relative.status, CoverStatus::Repo);
    assert_eq!(
        relative.explicit.as_ref().unwrap().resolved,
        "content/images/cover.png"
    );

    let sibling = article(&index, "content/posts/sibling.md");
    assert_eq!(sibling.status, CoverStatus::Repo);
    assert_eq!(
        sibling.explicit.as_ref().unwrap().resolved,
        "content/posts/local.png"
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn reads_nested_and_block_list_cover_fields() {
    let dir = hugo_site("fields");
    write_png(&dir, "static/images/covers/tech/a.png", 1600, 900);
    write(
        &dir,
        "content/posts/nested.md",
        "---\ntitle: 嵌套\ncover:\n  image: /images/covers/tech/a.png\n  alt: 极光\n---\n\n正文\n",
    );
    write(
        &dir,
        "content/posts/list.md",
        "---\ntitle: 列表\nimages:\n  - /images/covers/tech/a.png\n  - /images/other.png\n---\n\n正文\n",
    );

    let index = scan_covers(&dir);
    let nested = article(&index, "content/posts/nested.md");
    let cover = nested.explicit.as_ref().unwrap();
    assert_eq!(cover.field.as_deref(), Some("cover.image"));
    assert_eq!(cover.resolved, "static/images/covers/tech/a.png");

    let list = article(&index, "content/posts/list.md");
    let cover = list.explicit.as_ref().unwrap();
    assert_eq!(cover.field.as_deref(), Some("images"));
    assert_eq!(cover.resolved, "static/images/covers/tech/a.png");
    let _ = fs::remove_dir_all(&dir);
}

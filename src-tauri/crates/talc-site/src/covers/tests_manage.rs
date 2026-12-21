use std::fs;
use std::path::Path;

use super::config::{load_config, save_config};
use super::tests::{hugo_site, sandbox, write};
use super::write::clear_cover;
use super::*;
use talc_core::codes;

fn dims(path: &Path) -> (u32, u32) {
    let bytes = fs::read(path).unwrap();
    let image = ::image::load_from_memory(&bytes).unwrap();
    (image.width(), image.height())
}

fn real_png(root: &Path, rel: &str, width: u32, height: u32) {
    let path = root.join(rel);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    ::image::RgbImage::from_pixel(width, height, ::image::Rgb([40, 80, 120]))
        .save(&path)
        .unwrap();
}

#[test]
fn clear_cover_blanks_field_and_keeps_format() {
    let dir = hugo_site("clear");
    let quoted =
        "---\ntitle: A\ncover: \"/images/covers/a.png\" # 封面\ndate: 2026-12-01\n---\n\n正文\n";
    write(&dir, "content/posts/a.md", quoted);
    write(
        &dir,
        "content/posts/b.md",
        "---\ntitle: B\ncover: /images/covers/b.png\n---\n\n正文\n",
    );
    write(
        &dir,
        "content/posts/nested.md",
        "---\ntitle: N\ncover:
  image: /images/covers/a.png\n---\n\n正文\n",
    );

    let first = clear_cover(&dir, "content/posts/a.md", "cover").unwrap();
    assert!(first.applied);
    let text = fs::read_to_string(dir.join("content/posts/a.md")).unwrap();
    assert!(text.contains("cover: \"\" # 封面"));
    assert!(text.contains("date: 2026-12-01"));
    undo_cover(&dir, first.backup.as_deref().unwrap()).unwrap();
    assert_eq!(
        fs::read_to_string(dir.join("content/posts/a.md")).unwrap(),
        quoted
    );

    let second = clear_cover(&dir, "content/posts/b.md", "cover").unwrap();
    assert!(second.applied);
    assert!(fs::read_to_string(dir.join("content/posts/b.md"))
        .unwrap()
        .contains("cover: \"\""));

    let nested = clear_cover(&dir, "content/posts/nested.md", "cover").unwrap();
    assert!(!nested.applied);
    assert_eq!(nested.reason.as_deref(), Some("nested"));
    let missing = clear_cover(&dir, "content/posts/b.md", "top_img").unwrap();
    assert_eq!(missing.reason.as_deref(), Some("not_found"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn delete_cover_clears_articles_and_removes_file() {
    let dir = hugo_site("delete-used");
    real_png(&dir, "static/images/covers/a.png", 1600, 900);
    write(
        &dir,
        "content/posts/a.md",
        "---\ntitle: A\ncover: \"/images/covers/a.png\"\n---\n\n正文\n",
    );
    write(
        &dir,
        "content/posts/b.md",
        "---\ntitle: B\ncover: /images/covers/a.png\n---\n\n正文\n",
    );
    write(&dir, "content/posts/c.md", "---\ntitle: C\n---\n\n正文\n");

    let result = delete_cover(&dir, "static/images/covers/a.png").unwrap();
    assert!(result.deleted);
    assert_eq!(result.cleared.len(), 2);
    assert!(result.blocked.is_empty());
    assert!(!dir.join("static/images/covers/a.png").exists());
    assert!(dir
        .join(result.cleared[0].backup.as_deref().unwrap())
        .is_file());
    for name in ["a.md", "b.md"] {
        let text = fs::read_to_string(dir.join("content/posts").join(name)).unwrap();
        assert!(text.contains("cover: \"\""), "{name}: {text}");
    }
    let index = scan_covers(&dir);
    assert!(index
        .articles
        .iter()
        .all(|item| item.status == CoverStatus::None));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn delete_cover_blocks_on_nested_field_and_keeps_file() {
    let dir = hugo_site("delete-blocked");
    real_png(&dir, "static/images/covers/a.png", 1600, 900);
    let original = "---\ntitle: N\ncover:
  image: /images/covers/a.png\n---\n\n正文\n";
    write(&dir, "content/posts/n.md", original);

    let result = delete_cover(&dir, "static/images/covers/a.png").unwrap();
    assert!(!result.deleted);
    assert_eq!(result.blocked.len(), 1);
    assert_eq!(result.blocked[0].article, "content/posts/n.md");
    assert_eq!(result.blocked[0].reason.as_deref(), Some("nested"));
    assert!(dir.join("static/images/covers/a.png").is_file());
    assert_eq!(
        fs::read_to_string(dir.join("content/posts/n.md")).unwrap(),
        original
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn delete_unused_cover_succeeds() {
    let dir = hugo_site("delete-unused");
    real_png(&dir, "static/images/covers/a.png", 1600, 900);
    let result = delete_cover(&dir, "static/images/covers/a.png").unwrap();
    assert!(result.deleted);
    assert!(result.cleared.is_empty());
    assert!(!dir.join("static/images/covers/a.png").exists());
    let error = delete_cover(&dir, "static/images/covers/a.png").unwrap_err();
    assert_eq!(error.code, codes::FILE_NOT_FOUND);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn rename_cover_updates_site_and_relative_frontmatter() {
    let dir = hugo_site("rename");
    real_png(&dir, "static/images/covers/old.png", 1600, 900);
    write(
        &dir,
        "content/posts/a.md",
        "---\ntitle: A\ncover: \"/images/covers/old.png\"\n---\n\n正文\n",
    );
    write(
        &dir,
        "content/posts/b.md",
        "---\ntitle: B\ncover: ../../static/images/covers/old.png\n---\n\n正文\n",
    );
    write(
        &dir,
        "content/posts/c.md",
        "---\ntitle: C\ncover: https://i.example.com/old.png\n---\n\n正文\n",
    );

    let result = rename_cover(&dir, "static/images/covers/old.png", "new").unwrap();
    assert!(result.renamed);
    assert_eq!(result.new_path, "static/images/covers/new.png");
    assert_eq!(result.new_url, "/images/covers/new.png");
    assert_eq!(result.updated.len(), 2);
    assert!(!dir.join("static/images/covers/old.png").exists());
    assert!(dir.join("static/images/covers/new.png").is_file());
    assert!(fs::read_to_string(dir.join("content/posts/a.md"))
        .unwrap()
        .contains("cover: \"/images/covers/new.png\""));
    assert!(fs::read_to_string(dir.join("content/posts/b.md"))
        .unwrap()
        .contains("cover: ../../static/images/covers/new.png"));
    assert!(fs::read_to_string(dir.join("content/posts/c.md"))
        .unwrap()
        .contains("https://i.example.com/old.png"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn rename_rejects_bad_or_existing_names_and_nested_refs() {
    let dir = hugo_site("rename-refuse");
    real_png(&dir, "static/images/covers/old.png", 1600, 900);
    real_png(&dir, "static/images/covers/taken.png", 1600, 900);

    let exists = rename_cover(&dir, "static/images/covers/old.png", "taken.png").unwrap_err();
    assert_eq!(exists.code, codes::COVER_NAME_EXISTS);
    let bad = rename_cover(&dir, "static/images/covers/old.png", "../escape").unwrap_err();
    assert_eq!(bad.code, codes::COVER_NAME_INVALID);
    let same = rename_cover(&dir, "static/images/covers/old.png", "old.png").unwrap_err();
    assert_eq!(same.code, codes::COVER_NAME_INVALID);

    write(
        &dir,
        "content/posts/n.md",
        "---\ntitle: N\ncover:
  image: /images/covers/old.png\n---\n\n正文\n",
    );
    let blocked = rename_cover(&dir, "static/images/covers/old.png", "new.png").unwrap();
    assert!(!blocked.renamed);
    assert_eq!(blocked.blocked.len(), 1);
    assert!(dir.join("static/images/covers/old.png").is_file());
    assert!(!dir.join("static/images/covers/new.png").exists());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn resize_cover_center_crops_and_backs_up() {
    let dir = hugo_site("resize");
    real_png(&dir, "static/images/covers/wide.png", 1600, 900);
    let result = resize_cover(&dir, "static/images/covers/wide.png", 800, 800).unwrap();
    assert_eq!((result.width, result.height), (800, 800));
    assert_eq!(result.url, "/images/covers/wide.png");
    assert!(result.bytes > 0);
    assert_eq!(dims(&dir.join("static/images/covers/wide.png")), (800, 800));
    assert_eq!(dims(&dir.join(&result.backup)), (1600, 900));

    let bad = resize_cover(&dir, "static/images/covers/wide.png", 0, 100).unwrap_err();
    assert_eq!(bad.code, codes::COVER_CONFIG_INVALID);

    write(&dir, "static/images/covers/anim.gif", "GIF89a");
    let unsupported = resize_cover(&dir, "static/images/covers/anim.gif", 100, 100).unwrap_err();
    assert_eq!(unsupported.code, codes::COVER_UNSUPPORTED_IMAGE);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn standard_size_roundtrips_and_reaches_index() {
    let dir = hugo_site("size");
    assert!(load_config(&dir).standard_size.is_none());
    let mut config = load_config(&dir);
    config.standard_size = Some(CoverSize {
        width: 1200,
        height: 630,
    });
    save_config(&dir, &config).unwrap();
    let loaded = load_config(&dir);
    assert_eq!(
        loaded.standard_size,
        Some(CoverSize {
            width: 1200,
            height: 630
        })
    );
    let index = scan_covers(&dir);
    assert_eq!(
        index.standard_size,
        Some(CoverSize {
            width: 1200,
            height: 630
        })
    );

    let mut bad = loaded;
    bad.standard_size = Some(CoverSize {
        width: 0,
        height: 630,
    });
    let error = save_config(&dir, &bad).unwrap_err();
    assert_eq!(error.code, codes::COVER_CONFIG_INVALID);
    let _ = sandbox("unused");
    let _ = fs::remove_dir_all(&dir);
}

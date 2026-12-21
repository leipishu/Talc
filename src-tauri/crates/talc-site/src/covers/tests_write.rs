use std::fs;

use super::tests::{hugo_site, sandbox, write, write_png};
use super::*;
use talc_core::codes;

#[test]
fn assign_patches_one_line_and_keeps_comments() {
    let dir = hugo_site("assign");
    let original = "---\ntitle: 旧标题\n# 保留这行注释\ncover: \"/images/covers/old.png\" # 封面说明\ndate: 2026-12-01\n---\n\n正文\n";
    write(&dir, "content/posts/a.md", original);

    let result = assign_cover(
        &dir,
        "content/posts/a.md",
        "cover",
        "/images/covers/new.png",
    )
    .unwrap();
    assert!(result.applied);
    assert_eq!(result.article, "content/posts/a.md");
    assert_eq!(result.line, Some(4));
    assert!(result.backup.is_some());

    let patched = fs::read_to_string(dir.join("content/posts/a.md")).unwrap();
    assert!(patched.contains("cover: \"/images/covers/new.png\" # 封面说明"));
    assert!(patched.contains("# 保留这行注释"));
    assert!(patched.contains("date: 2026-12-01"));

    let backup = result.backup.unwrap();
    assert!(dir.join(&backup).is_file());
    let restored = undo_cover(&dir, &backup).unwrap();
    assert_eq!(restored, "content/posts/a.md");
    assert_eq!(
        fs::read_to_string(dir.join("content/posts/a.md")).unwrap(),
        original
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn assign_creates_front_matter_and_appends_missing_field() {
    let dir = hugo_site("assign-new");
    write(&dir, "content/posts/plain.md", "# 只有正文\n\n内容\n");
    let result = assign_cover(&dir, "content/posts/plain.md", "cover", "/images/a.png").unwrap();
    assert!(result.applied);
    let text = fs::read_to_string(dir.join("content/posts/plain.md")).unwrap();
    assert!(text.starts_with("---\ncover: /images/a.png\n---\n# 只有正文"));
    assert_eq!(result.line, Some(2));

    write(&dir, "content/posts/b.md", "---\ntitle: B\n---\n\n正文\n");
    let result = assign_cover(
        &dir,
        "content/posts/b.md",
        "top_img",
        "https://i.example.com/x.jpg",
    )
    .unwrap();
    assert!(result.applied);
    let text = fs::read_to_string(dir.join("content/posts/b.md")).unwrap();
    assert!(text.contains("top_img: https://i.example.com/x.jpg"));
    assert!(text.contains("title: B"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn assign_refuses_nested_fields_and_bad_paths() {
    let dir = hugo_site("assign-refuse");
    write(
        &dir,
        "content/posts/nested.md",
        "---\ntitle: 嵌套\ncover:\n  image: /images/a.png\n---\n\n正文\n",
    );
    let result = assign_cover(&dir, "content/posts/nested.md", "cover", "/images/b.png").unwrap();
    assert!(!result.applied);
    assert_eq!(result.reason.as_deref(), Some("nested"));
    let dotted = assign_cover(
        &dir,
        "content/posts/nested.md",
        "cover.image",
        "/images/b.png",
    )
    .unwrap();
    assert!(!dotted.applied);
    assert_eq!(dotted.reason.as_deref(), Some("nested"));

    let traversal = assign_cover(&dir, "../outside.md", "cover", "/x.png").unwrap();
    assert!(!traversal.applied);
    assert_eq!(traversal.reason.as_deref(), Some("bad_article"));
    let non_md = assign_cover(&dir, "hugo.toml", "cover", "/x.png").unwrap();
    assert!(!non_md.applied);
    assert_eq!(non_md.reason.as_deref(), Some("bad_article"));
    let empty = assign_cover(&dir, "content/posts/nested.md", "cover", "  ").unwrap();
    assert_eq!(empty.reason.as_deref(), Some("empty"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn remove_deletes_only_the_cover_line() {
    let dir = hugo_site("remove");
    write(
        &dir,
        "content/posts/a.md",
        "---\ntitle: A\ncover: /images/a.png\ntags: [x]\n---\n\n正文\n",
    );
    let result = remove_cover(&dir, "content/posts/a.md", "cover").unwrap();
    assert!(result.applied);
    let text = fs::read_to_string(dir.join("content/posts/a.md")).unwrap();
    assert!(!text.contains("cover:"));
    assert!(text.contains("title: A"));
    assert!(text.contains("tags: [x]"));
    assert!(text.ends_with("---\n\n正文\n"));

    let again = remove_cover(&dir, "content/posts/a.md", "cover").unwrap();
    assert!(!again.applied);
    assert_eq!(again.reason.as_deref(), Some("not_found"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn batch_assign_reports_each_item() {
    let dir = hugo_site("batch");
    write(&dir, "content/posts/a.md", "---\ntitle: A\n---\n\n正文\n");
    write(&dir, "content/posts/b.md", "---\ntitle: B\n---\n\n正文\n");
    let items = vec![
        CoverAssignItem {
            article: "content/posts/a.md".to_string(),
            field: "cover".to_string(),
            value: "/images/a.png".to_string(),
        },
        CoverAssignItem {
            article: "content/posts/missing.md".to_string(),
            field: "cover".to_string(),
            value: "/images/b.png".to_string(),
        },
        CoverAssignItem {
            article: "content/posts/b.md".to_string(),
            field: "cover".to_string(),
            value: "/images/b.png".to_string(),
        },
    ];
    let results = assign_covers(&dir, &items);
    assert_eq!(results.len(), 3);
    assert!(results[0].applied);
    assert!(!results[1].applied);
    assert_eq!(results[1].reason.as_deref(), Some("bad_article"));
    assert!(results[2].applied);
    assert!(fs::read_to_string(dir.join("content/posts/a.md"))
        .unwrap()
        .contains("cover: /images/a.png"));
    assert!(fs::read_to_string(dir.join("content/posts/b.md"))
        .unwrap()
        .contains("cover: /images/b.png"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn import_copies_into_cover_folder_with_dedupe() {
    let dir = hugo_site("import");
    write_png(&dir, "content/posts/src.png", 1600, 900);
    let source = dir
        .join("content/posts/src.png")
        .to_string_lossy()
        .to_string();

    let first = import_cover(&dir, &source, "static/images/covers").unwrap();
    assert_eq!(first.name, "src.png");
    assert_eq!(first.path, "static/images/covers/src.png");
    assert_eq!(first.url, "/images/covers/src.png");
    assert_eq!(first.width, Some(1600));
    assert_eq!(first.height, Some(900));
    assert!(dir.join("static/images/covers/src.png").is_file());

    let second = import_cover(&dir, &source, "static/images/covers").unwrap();
    assert_eq!(second.name, "src-2.png");
    assert_eq!(second.url, "/images/covers/src-2.png");

    let bad_folder = import_cover(&dir, &source, "content/posts").unwrap_err();
    assert_eq!(bad_folder.code, codes::COVER_CONFIG_INVALID);
    write(&dir, "content/posts/note.txt", "x");
    let bad_type = import_cover(
        &dir,
        &dir.join("content/posts/note.txt").to_string_lossy(),
        "static/images/covers",
    )
    .unwrap_err();
    assert_eq!(bad_type.code, codes::COVER_CONFIG_INVALID);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn undo_rejects_paths_outside_backup() {
    let dir = sandbox("undo");
    write(&dir, "a.md", "x");
    let error = undo_cover(&dir, "a.md").unwrap_err();
    assert_eq!(error.code, codes::COVER_CONFIG_INVALID);
    let error = undo_cover(&dir, ".talc/backup/1/../../a.md").unwrap_err();
    assert_eq!(error.code, codes::COVER_CONFIG_INVALID);
    let _ = fs::remove_dir_all(&dir);
}

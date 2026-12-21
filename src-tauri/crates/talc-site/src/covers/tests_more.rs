use std::fs;

use super::config::{default_groups, load_config, save_config};
use super::image;
use super::resolve::front_value;
use super::tests::{article, hugo_site, sandbox, write, write_png};
use super::*;
use talc_core::codes;

#[test]
fn front_value_handles_quotes_and_nulls() {
    let inner = "title: \"x\"\ncover: '~/a.png'\nempty: ~\ncover2:\n  image: \"/img/a.png\"\n";
    assert_eq!(front_value(inner, "title").as_deref(), Some("x"));
    assert_eq!(front_value(inner, "cover").as_deref(), Some("~/a.png"));
    assert_eq!(front_value(inner, "empty"), None);
    assert_eq!(
        front_value(inner, "cover2.image").as_deref(),
        Some("/img/a.png")
    );
    assert_eq!(front_value(inner, "cover2.missing"), None);
}

#[test]
fn pin_overrides_scores() {
    let dir = hugo_site("pin");
    write_png(&dir, "static/images/covers/tech/a.png", 1600, 900);
    write_png(&dir, "static/images/covers/travel/b.png", 1600, 900);
    write(
        &dir,
        "content/posts/x.md",
        "---\ntitle: 技术\ntags: [tech]\n---\n\n正文\n",
    );
    let mut config = load_config(&dir);
    config.groups[0].folder_keywords.insert(
        "static/images/covers/tech".to_string(),
        vec!["tech".to_string()],
    );
    config.pins.insert(
        "content/posts/x.md".to_string(),
        "static/images/covers/travel".to_string(),
    );
    save_config(&dir, &config).unwrap();

    let index = scan_covers(&dir);
    let item = article(&index, "content/posts/x.md");
    assert_eq!(
        item.pinned_folder.as_deref(),
        Some("static/images/covers/travel")
    );
    assert_eq!(
        item.recommended_folder.as_deref(),
        Some("static/images/covers/travel")
    );
    assert_eq!(item.folder_scores[0].folder, "static/images/covers/travel");
    assert_eq!(item.folder_scores[0].score, 100);
    assert_eq!(item.folder_scores[0].reasons[0].kind, "pin");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn default_groups_follow_profile_and_config_roundtrips() {
    let dir = hugo_site("config");
    let groups = default_groups(&dir);
    assert_eq!(groups.len(), 1);
    assert_eq!(groups[0].id, "content");
    assert_eq!(groups[0].dirs, vec!["content"]);

    let mut config = load_config(&dir);
    config.groups[0].id = String::new();
    config.groups[0].name = String::new();
    config.groups[0].dirs = vec!["content/".to_string(), "content".to_string()];
    config.groups.push(ScanGroup {
        id: String::new(),
        name: "副本".to_string(),
        dirs: vec!["content/posts".to_string()],
        exclude: Vec::new(),
        framework: None,
        cover_fields: Vec::new(),
        cover_folders: Vec::new(),
        default_folder: None,
        folder_keywords: Default::default(),
        remote_policy: RemotePolicy::Warn,
    });
    let saved = save_config(&dir, &config).unwrap();
    assert_eq!(saved.groups[0].id, "group-1");
    assert_eq!(saved.groups[0].name, "group-1");
    assert_eq!(saved.groups[0].dirs, vec!["content"]);
    assert_eq!(saved.groups[1].id, "group-2");
    assert!(dir.join(".talc/covers.json").is_file());
    let reloaded = load_config(&dir);
    assert_eq!(reloaded, saved);

    let mut bad = config.clone();
    bad.groups[0].dirs = vec!["../outside".to_string()];
    let error = save_config(&dir, &bad).unwrap_err();
    assert_eq!(error.code, codes::COVER_CONFIG_INVALID);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn excluded_directories_are_skipped() {
    let dir = hugo_site("exclude");
    write(
        &dir,
        "content/posts/keep.md",
        "---\ntitle: 保留\n---\n\n正文\n",
    );
    write(
        &dir,
        "content/posts/drafts/skip.md",
        "---\ntitle: 跳过\n---\n\n正文\n",
    );

    let index = scan_covers(&dir);
    assert!(index
        .articles
        .iter()
        .any(|item| item.path == "content/posts/keep.md"));
    assert!(index
        .articles
        .iter()
        .any(|item| item.path == "content/posts/drafts/skip.md"));

    let mut config = load_config(&dir);
    config.groups[0]
        .exclude
        .push("content/posts/drafts".to_string());
    save_config(&dir, &config).unwrap();
    let index = scan_covers(&dir);
    assert!(index
        .articles
        .iter()
        .all(|item| item.path != "content/posts/drafts/skip.md"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn reads_image_headers_without_decoding() {
    let dir = sandbox("image");
    write_png(&dir, "a.png", 1600, 900);
    assert_eq!(image::size(&dir.join("a.png")), Some((1600, 900)));

    let mut gif = b"GIF89a".to_vec();
    gif.extend_from_slice(&320u16.to_le_bytes());
    gif.extend_from_slice(&200u16.to_le_bytes());
    gif.extend_from_slice(&[0; 8]);
    write(&dir, "b.gif", "");
    fs::write(dir.join("b.gif"), &gif).unwrap();
    assert_eq!(image::size(&dir.join("b.gif")), Some((320, 200)));

    let mut webp = b"RIFF".to_vec();
    webp.extend_from_slice(&[0; 4]);
    webp.extend_from_slice(b"WEBP");
    webp.extend_from_slice(b"VP8X");
    webp.extend_from_slice(&10u32.to_le_bytes());
    webp.extend_from_slice(&[0; 4]);
    webp.extend_from_slice(&[0x7F, 0x07, 0x00]);
    webp.extend_from_slice(&[0x37, 0x04, 0x00]);
    fs::write(dir.join("c.webp"), &webp).unwrap();
    assert_eq!(image::size(&dir.join("c.webp")), Some((1920, 1080)));

    let jpeg = [
        0xFF, 0xD8, 0xFF, 0xC0, 0x00, 0x11, 0x08, 0x02, 0x1C, 0x02, 0xD0, 0x00, 0x00,
    ];
    fs::write(dir.join("d.jpg"), jpeg).unwrap();
    assert_eq!(image::size(&dir.join("d.jpg")), Some((720, 540)));

    fs::write(dir.join("e.txt"), "not an image").unwrap();
    assert_eq!(image::size(&dir.join("e.txt")), None);
    assert_eq!(image::size(&dir.join("missing.png")), None);
    let _ = fs::remove_dir_all(&dir);
}

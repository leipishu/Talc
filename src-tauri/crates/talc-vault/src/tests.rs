//! 文件库的行为测试。夹具是一份带 `posts/` 与 `node_modules/` 的临时目录。

#![allow(clippy::unwrap_used)]

use std::fs;

use std::path::{Path, PathBuf};

use super::*;

use crate::attachment::decode_base64;

fn sandbox(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-vault-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("posts")).unwrap();
    fs::create_dir_all(dir.join("node_modules")).unwrap();
    fs::write(dir.join("posts/a.md"), "# a\n").unwrap();
    fs::write(dir.join("b.md"), "# b\n").unwrap();
    dir
}

#[test]
fn lists_dirs_first_and_skips_noise() {
    let dir = sandbox("tree");
    let nodes = list_tree(&dir, 3).unwrap();
    let names: Vec<&str> = nodes.iter().map(|n| n.name.as_str()).collect();
    assert_eq!(names, vec!["posts", "a.md", "b.md"]);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn roundtrips_gb18030_and_bom() {
    let dir = sandbox("encoding");
    let gb = dir.join("gb.md");
    let (bytes, _, _) = encoding_rs::GB18030.encode("# 中文标题\n");
    fs::write(&gb, &bytes).unwrap();
    let decoded = read_text_detected(&gb).unwrap();
    assert_eq!(decoded.encoding, "gb18030");
    assert_eq!(decoded.text, "# 中文标题\n");

    write_text_encoded(&gb, "# 修改后的中文\n", "gb18030").unwrap();
    let raw = fs::read(&gb).unwrap();
    let (text, _, _) = encoding_rs::GB18030.decode(&raw);
    assert_eq!(text, "# 修改后的中文\n");

    let bom = dir.join("bom.md");
    write_text_encoded(&bom, "hello\n", "utf-8-bom").unwrap();
    assert!(fs::read(&bom).unwrap().starts_with(&[0xEF, 0xBB, 0xBF]));
    let decoded = read_text_detected(&bom).unwrap();
    assert_eq!(decoded.encoding, "utf-8-bom");
    assert_eq!(decoded.text, "hello\n");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn roundtrips_utf16_le_and_be() {
    let dir = sandbox("utf16");
    for (name, encoding, bom) in [
        ("le.md", "utf-16le", [0xFFu8, 0xFE]),
        ("be.md", "utf-16be", [0xFEu8, 0xFF]),
    ] {
        let file = dir.join(name);
        let text = "# 中文标题\n第二行 😀\n";
        write_text_encoded(&file, text, encoding).unwrap();
        let raw = fs::read(&file).unwrap();
        assert_eq!(&raw[..2], &bom);
        let decoded = read_text_detected(&file).unwrap();
        assert_eq!(decoded.encoding, encoding);
        assert_eq!(decoded.text, text);

        // 再次写回（内容变化）编码与 BOM 仍保持不变
        let changed = "# 改过的内容\n";
        write_text_encoded(&file, changed, encoding).unwrap();
        let decoded = read_text_detected(&file).unwrap();
        assert_eq!(decoded.encoding, encoding);
        assert_eq!(decoded.text, changed);
    }
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn round_trips_text() {
    let dir = sandbox("io");
    let file = dir.join("c.md");
    write_text(&file, "内容\n").unwrap();
    assert_eq!(read_text(&file).unwrap(), "内容\n");
    let _ = fs::remove_dir_all(&dir);
}

/// "没就建一个"的调用方靠这个码分支：缺文件必须报 not_found，
/// 不能和"读不了"混成同一个错误。
#[test]
fn missing_file_is_not_found() {
    let dir = sandbox("missing");
    let error = read_text(&dir.join("还没建.md")).unwrap_err();
    assert_eq!(error.code, "file.not_found");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn reports_missing_root() {
    let missing = std::env::temp_dir().join("talc-does-not-exist");
    assert_eq!(list_tree(&missing, 2).unwrap_err().code, "vault.not_found");
}

#[test]
fn refuses_to_overwrite_on_create() {
    let dir = sandbox("create");
    create_note(&dir.join("new.md"), "内容\n").unwrap();
    assert_eq!(read_text(&dir.join("new.md")).unwrap(), "内容\n");
    assert_eq!(
        create_note(&dir.join("new.md"), "覆盖\n").unwrap_err().code,
        "file.exists"
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn creates_missing_parent_dirs() {
    let dir = sandbox("mkdir");
    create_note(&dir.join("deep/nested/n.md"), "x\n").unwrap();
    assert!(dir.join("deep/nested/n.md").exists());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn renames_and_guards_target() {
    let dir = sandbox("rename");
    fs::write(dir.join("a.md"), "a\n").unwrap();
    fs::write(dir.join("b.md"), "b\n").unwrap();

    rename_path(&dir.join("a.md"), &dir.join("c.md")).unwrap();
    assert!(!dir.join("a.md").exists());
    assert_eq!(read_text(&dir.join("c.md")).unwrap(), "a\n");

    assert_eq!(
        rename_path(&dir.join("c.md"), &dir.join("b.md"))
            .unwrap_err()
            .code,
        "file.exists"
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn trash_moves_instead_of_deleting() {
    let dir = sandbox("trash");
    let file = dir.join("b.md");
    let moved = trash_path(&dir, &file).unwrap();

    assert!(!file.exists());
    assert!(Path::new(&moved).exists());
    assert_eq!(read_text(Path::new(&moved)).unwrap(), "# b\n");
    // 回收站是点目录，不该出现在树里
    let names: Vec<String> = list_tree(&dir, 3)
        .unwrap()
        .into_iter()
        .map(|n| n.name)
        .collect();
    assert!(!names.iter().any(|n| n == ".talc"));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn trash_keeps_original_path_and_restores() {
    let dir = sandbox("trash-roundtrip");
    let file = dir.join("posts/keep.md");
    fs::write(&file, "别丢\n").unwrap();

    let entry = trash_path(&dir, &file).unwrap();
    assert!(!file.exists());

    let listed = list_trash(&dir).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].name, "keep.md");
    assert_eq!(listed[0].original, "posts/keep.md");
    assert_eq!(listed[0].size, "别丢\n".len() as u64);

    restore_trash(&dir, Path::new(&entry)).unwrap();
    assert_eq!(read_text(&file).unwrap(), "别丢\n");
    assert!(list_trash(&dir).unwrap().is_empty());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn restore_does_not_overwrite() {
    let dir = sandbox("trash-collision");
    let file = dir.join("b.md");
    fs::write(&file, "新内容\n").unwrap();
    let entry = trash_path(&dir, &file).unwrap();

    fs::write(&file, "后来的\n").unwrap();
    let restored = restore_trash(&dir, Path::new(&entry)).unwrap();

    assert_eq!(read_text(&file).unwrap(), "后来的\n");
    assert_eq!(read_text(Path::new(&restored)).unwrap(), "新内容\n");
    assert_eq!(Path::new(&restored).file_name().unwrap(), "b 2.md");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn purge_and_empty_clear_the_bin() {
    let dir = sandbox("trash-purge");
    let one = trash_path(&dir, &dir.join("b.md")).unwrap();
    let two = trash_path(&dir, &dir.join("posts/a.md")).unwrap();
    assert_eq!(list_trash(&dir).unwrap().len(), 2);

    purge_trash(&dir, Path::new(&one)).unwrap();
    assert_eq!(list_trash(&dir).unwrap().len(), 1);

    empty_trash(&dir).unwrap();
    assert!(list_trash(&dir).unwrap().is_empty());
    assert!(!Path::new(&two).exists());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn refuses_paths_outside_the_bin() {
    let dir = sandbox("trash-guard");
    let outside = dir.join("b.md");
    let err = purge_trash(&dir, &outside).unwrap_err();
    assert_eq!(err.code, "file.outside_trash");
    assert!(outside.exists());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn decodes_base64_payloads() {
    assert_eq!(decode_base64("aGVsbG8=").unwrap(), b"hello");
    assert_eq!(
        decode_base64("data:image/png;base64,aGVsbG8=").unwrap(),
        b"hello"
    );
    assert_eq!(decode_base64("aGVs\nbG8=").unwrap(), b"hello");
    assert!(decode_base64("!!!!").is_err());
}

#[test]
fn saves_attachments_without_overwriting() {
    let dir = sandbox("attach");
    let first = save_attachment(&dir, "shot.png", "aGVsbG8=", None).unwrap();
    let second = save_attachment(&dir, "shot.png", "aGVsbG8=", None).unwrap();

    assert_eq!(first, "assets/shot.png");
    assert_eq!(second, "assets/shot 2.png");
    assert_eq!(read_text(&dir.join(&first)).unwrap(), "hello");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn writes_raw_bytes_and_dedupes_names() {
    let dir = sandbox("attach-raw");
    let first = save_attachment_bytes(&dir, "图 1.png", &[0x89, 0x50, 0x4e, 0x47], None).unwrap();
    let second = save_attachment_bytes(&dir, "图 1.png", &[0x01], None).unwrap();

    assert_eq!(first, "assets/图 1.png");
    assert_eq!(second, "assets/图 1 2.png");
    assert_eq!(
        fs::read(dir.join(&first)).unwrap(),
        vec![0x89, 0x50, 0x4e, 0x47]
    );
    assert_eq!(
        save_attachment_bytes(&dir, "empty.png", &[], None)
            .unwrap_err()
            .code,
        "file.empty"
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn copies_an_outside_file_into_the_vault() {
    let dir = sandbox("attach-copy");
    let source = std::env::temp_dir().join(format!("talc-pick-{}.png", std::process::id()));
    fs::write(&source, b"png bytes").unwrap();

    let rel = copy_attachment(&dir, &source, Some("static/images")).unwrap();
    assert!(rel.replace('\\', "/").starts_with("static/images/"));
    assert_eq!(fs::read(dir.join(&rel)).unwrap(), b"png bytes");
    assert!(source.exists(), "复制不是搬走，源文件必须留着");

    assert_eq!(
        copy_attachment(&dir, &source.with_extension("missing"), None)
            .unwrap_err()
            .code,
        "file.not_found"
    );
    let _ = fs::remove_file(&source);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn probes_assets_and_decodes_percent_escapes() {
    let dir = sandbox("attach-probe");
    let file = dir.join("a.png");
    fs::write(&file, b"1234").unwrap();

    assert_eq!(probe_asset(&file), Some(4));
    assert_eq!(probe_asset(&dir), None, "目录不算图片");
    assert_eq!(probe_asset(&dir.join("missing.png")), None);

    assert_eq!(
        percent_decode("%E4%B8%AD%E6%96%87/a%20b.png"),
        "中文/a b.png"
    );
    assert_eq!(percent_decode("100%"), "100%");
    assert_eq!(percent_decode("plain"), "plain");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn honors_custom_attachment_dir() {
    let dir = sandbox("attach-custom");
    let rel = save_attachment(&dir, "a.png", "aGVsbG8=", Some("files/images")).unwrap();
    assert!(rel.replace('\\', "/").starts_with("files/images/"));
    assert_eq!(read_text(&dir.join(&rel)).unwrap(), "hello");
    assert_eq!(
        save_attachment(&dir, "b.png", "aGVsbG8=", Some("../escape"))
            .unwrap_err()
            .code,
        "path.outside"
    );
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn keeps_a_conflict_copy() {
    let dir = sandbox("conflict");
    let rel = write_conflict(&dir, "a.md", "磁盘上的版本\n").unwrap();
    assert!(rel.starts_with(".talc/conflicts/"));
    assert_eq!(read_text(&dir.join(&rel)).unwrap(), "磁盘上的版本\n");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn trashes_a_git_cloned_directory() {
    let root = std::env::temp_dir().join(format!("talc-trash-probe-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("themes/paper/.git/objects/pack")).unwrap();
    std::fs::write(
        root.join("themes/paper/.git/HEAD"),
        "ref: refs/heads/main\n",
    )
    .unwrap();
    std::fs::write(root.join("themes/paper/theme.toml"), "name = \"paper\"\n").unwrap();

    let result = trash_path(&root, &root.join("themes/paper"));
    println!("trash result: {:?}", result);
    assert!(result.is_ok());
    assert!(!root.join("themes/paper").exists());

    let _ = std::fs::remove_dir_all(&root);
}

use super::*;
use std::fs;

fn sandbox(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-patch-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("content")).unwrap();
    dir
}

fn write(root: &Path, relative: &str, body: &str) {
    let path = root.join(relative);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(path, body).unwrap();
}

fn read(root: &Path, relative: &str) -> String {
    fs::read_to_string(root.join(relative)).unwrap()
}

#[test]
fn replaces_one_scalar_and_keeps_the_comment() {
    let dir = sandbox("yaml");
    write(
        &dir,
        "hugo.toml",
        "baseURL = \"https://old.example/\" # 站点地址\ntitle = \"旧标题\"\n",
    );

    let result = patch_config(&dir, "hugo.toml", "baseURL", "https://new.example/").unwrap();
    assert!(result.applied);
    assert_eq!(result.line, Some(1));

    let text = read(&dir, "hugo.toml");
    assert!(text.contains("https://new.example/"));
    assert!(text.contains("# 站点地址"));
    assert!(text.contains("旧标题"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn replaces_a_nested_scalar_in_a_table() {
    let dir = sandbox("nested");
    write(
        &dir,
        "hugo.toml",
        "title = \"x\"\n\n[params]\n  author = \"旧作者\"\n  description = \"不动\"\n",
    );

    let result = patch_config(&dir, "hugo.toml", "params.author", "新作者").unwrap();
    assert!(result.applied);

    let text = read(&dir, "hugo.toml");
    assert!(text.contains("新作者"));
    assert!(text.contains("不动"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn keeps_the_original_quote_style() {
    let dir = sandbox("quote");
    write(&dir, "hugo.toml", "title = \"旧标题\"\n");

    patch_config(&dir, "hugo.toml", "title", "新标题").unwrap();
    assert!(read(&dir, "hugo.toml").contains("title = \"新标题\""));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn quotes_values_that_need_it() {
    let dir = sandbox("colon");
    write(&dir, "hugo.toml", "title = \"x\"\n");

    patch_config(&dir, "hugo.toml", "title", "写作: 一个开始").unwrap();
    assert!(read(&dir, "hugo.toml").contains("title = \"写作: 一个开始\""));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn refuses_missing_keys_and_read_only_files() {
    let dir = sandbox("refuse");
    write(&dir, "hugo.toml", "title = \"x\"\n");
    write(&dir, "config/_default/params.yaml", "author: 旧作者\n");

    let missing = patch_config(&dir, "hugo.toml", "params.author", "新作者").unwrap();
    assert!(!missing.applied);
    assert_eq!(missing.reason.as_deref(), Some("not_found"));

    let unknown = patch_config(&dir, "nope.yml", "title", "x").unwrap();
    assert_eq!(unknown.reason.as_deref(), Some("unknown_file"));

    // 拆分文件里的键在 params.yaml 里，不在 hugo.toml
    let split = patch_config(&dir, "config/_default/params.yaml", "author", "新作者").unwrap();
    assert!(split.applied);
    assert!(read(&dir, "config/_default/params.yaml").contains("新作者"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn writes_a_backup_before_touching_the_file() {
    let dir = sandbox("backup");
    write(&dir, "hugo.toml", "title = \"旧标题\"\n");

    patch_config(&dir, "hugo.toml", "title", "新标题").unwrap();

    let backup_root = dir.join(".talc/backup");
    let mut stamps: Vec<_> = fs::read_dir(&backup_root)
        .unwrap()
        .flatten()
        .map(|entry| entry.path())
        .collect();
    stamps.sort();
    assert_eq!(stamps.len(), 1);

    let saved = fs::read_to_string(stamps[0].join("hugo.toml")).unwrap();
    assert!(saved.contains("旧标题"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn refuses_typescript_configs() {
    let dir = sandbox("readonly");
    fs::create_dir_all(dir.join("docs/.vitepress")).unwrap();
    write(
        &dir,
        "docs/.vitepress/config.ts",
        "export default {\n  title: \"旧标题\",\n};\n",
    );
    write(&dir, "docs/index.md", "");

    let result = patch_config(&dir, "docs/.vitepress/config.ts", "title", "新标题").unwrap();
    assert!(!result.applied);
    assert_eq!(result.reason.as_deref(), Some("read_only"));
    assert!(read(&dir, "docs/.vitepress/config.ts").contains("旧标题"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn patches_a_three_level_key() {
    let dir = sandbox("deep");
    write(
        &dir,
        "hugo.toml",
        "[markup]\n  [markup.goldmark]\n    [markup.goldmark.renderer]\n      unsafe = false\n",
    );

    let result =
        patch_config(&dir, "hugo.toml", "markup.goldmark.renderer.unsafe", "true").unwrap();
    assert!(result.applied);
    assert!(read(&dir, "hugo.toml").contains("unsafe = true"));

    let _ = fs::remove_dir_all(&dir);
}

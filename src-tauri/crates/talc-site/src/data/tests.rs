use super::*;
use std::fs;

fn sandbox(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-data-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("blog")).unwrap();
    fs::write(dir.join("docusaurus.config.js"), "").unwrap();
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
fn reads_mapping_tables() {
    let entries =
        parse("releases:\n  label: 发布\n  permalink: /releases\ndraft:\n  label: 草稿\n");
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[0].key, "releases");
    assert!(entries[0].writable);
    assert_eq!(entries[0].fields[1].name, "permalink");
    assert_eq!(entries[0].fields[1].value, "/releases");
}

#[test]
fn reads_list_tables_but_marks_them_read_only() {
    let entries = parse("- name: Talc\n  link: https://example.org\n- name: 另一个\n  link: /x\n");
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[0].key, "Talc");
    assert!(!entries[0].writable);
    assert_eq!(entries[0].fields[1].value, "https://example.org");
}

#[test]
fn lists_the_tables_a_site_actually_has() {
    let dir = sandbox("list");
    write(&dir, "blog/tags.yml", "releases:\n  label: 发布\n");
    write(&dir, "blog/authors.yml", "leipishu:\n  name: 雷劈树\n");

    let files = list_data(&dir);
    assert_eq!(files.len(), 2);
    let tags = files
        .iter()
        .find(|file| file.path == "blog/tags.yml")
        .unwrap();
    assert_eq!(tags.entries[0].key, "releases");

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn patches_one_field_and_keeps_the_rest() {
    let dir = sandbox("patch");
    write(
        &dir,
        "blog/tags.yml",
        "releases:\n  label: 发布\n  permalink: /releases\n",
    );

    let result = patch_entry(&dir, "blog/tags.yml", "releases", "label", "版本发布").unwrap();
    assert!(result.applied);

    let text = fs::read_to_string(dir.join("blog/tags.yml")).unwrap();
    assert!(text.contains("label: 版本发布"));
    assert!(text.contains("permalink: /releases"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn refuses_unknown_entries_and_list_tables() {
    let dir = sandbox("refuse");
    write(&dir, "blog/tags.yml", "releases:\n  label: 发布\n");

    let missing = patch_entry(&dir, "blog/tags.yml", "ghost", "label", "x").unwrap();
    assert!(!missing.applied);
    assert_eq!(missing.reason.as_deref(), Some("not_found"));

    let unknown = patch_entry(&dir, "blog/nope.yml", "a", "b", "c").unwrap();
    assert_eq!(unknown.reason.as_deref(), Some("unknown_file"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn hexo_list_data_cannot_be_patched() {
    let dir = std::env::temp_dir().join(format!("talc-data-hexo-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("source/_posts")).unwrap();
    fs::write(dir.join("_config.yml"), "title: x\n").unwrap();
    write(
        &dir,
        "_data/links.yml",
        "- name: Talc\n  link: https://example.org\n",
    );

    let files = list_data(&dir);
    let links = files
        .iter()
        .find(|file| file.path == "_data/links.yml")
        .unwrap();
    assert_eq!(links.entries[0].key, "Talc");
    assert!(!links.entries[0].writable);

    let result = patch_entry(&dir, "_data/links.yml", "Talc", "link", "/new").unwrap();
    assert!(!result.applied);

    let _ = fs::remove_dir_all(&dir);
}

/// 缩进列表：`list:` 下面再缩进的 `- name:` 曾经被读成一条记录、字段名带 `- `。
#[test]
fn indented_list_items_become_their_own_entries() {
    let text = "
class_name: 开启创造力
list:
  - name: Java
    color: '#fff'
    icon: https://x/java.jpg
  - name: Photoshop
    color: '#4082c3'
";
    let entries = parse(text);

    let keys: Vec<&str> = entries.iter().map(|entry| entry.key.as_str()).collect();
    assert_eq!(keys, vec!["class_name", "Java", "Photoshop"]);

    let java = &entries[1];
    assert_eq!(java.fields.len(), 3);
    assert_eq!(java.fields[0].name, "name");
    assert_eq!(java.fields[0].value, "Java");
    assert_eq!(java.fields[1].name, "color");
    assert!(!java.writable);
}

#[test]
fn json_data_files_are_parsed_as_structure() {
    let text = r#"{"tools": [{"name": "Java"}, {"name": "Vue"}]}"#;
    let entries = parse(text);
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0].key, "tools");
    assert_eq!(entries[0].fields[0].name, "tools");
    assert!(entries[0].fields[0].value.contains("Java"));
    assert!(entries[0].fields[0].value.contains("Vue"));
}

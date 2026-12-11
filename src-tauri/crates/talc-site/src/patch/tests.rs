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

/// TS 配置与 YAML 走同一条行级补丁：只换值，引号风格照旧。
#[test]
fn patches_typescript_configs_and_keeps_quote_style() {
    let dir = sandbox("ts");
    fs::create_dir_all(dir.join("docs/.vitepress")).unwrap();
    write(
        &dir,
        "docs/.vitepress/config.ts",
        "export default {\n  title: \"旧标题\",\n  lang: 'zh-CN',\n  cleanUrls: true,\n};\n",
    );
    write(&dir, "docs/index.md", "");

    let title = patch_config(&dir, "docs/.vitepress/config.ts", "title", "新标题").unwrap();
    assert!(title.applied);
    let text = read(&dir, "docs/.vitepress/config.ts");
    assert!(text.contains("title: \"新标题\","));
    // 其它行一个字节都不动
    assert!(text.contains("lang: 'zh-CN',"));
    assert!(text.contains("cleanUrls: true,"));

    // 单引号行改写之后仍是单引号：裸的 zh-CN 在 TS 里是标识符
    patch_config(&dir, "docs/.vitepress/config.ts", "lang", "en-US").unwrap();
    assert!(read(&dir, "docs/.vitepress/config.ts").contains("lang: 'en-US',"));

    patch_config(&dir, "docs/.vitepress/config.ts", "cleanUrls", "false").unwrap();
    assert!(read(&dir, "docs/.vitepress/config.ts").contains("cleanUrls: false,"));

    let _ = fs::remove_dir_all(&dir);
}

/// TS 里行尾 `// 注释` 与逗号都不能被吞掉：吞了逗号就是语法错误。
#[test]
fn keeps_trailing_comments_and_commas_in_typescript() {
    let dir = sandbox("ts-comment");
    fs::create_dir_all(dir.join("docs/.vitepress")).unwrap();
    write(
        &dir,
        "docs/.vitepress/config.ts",
        "export default {\n  title: \"旧标题\", // 站点名\n  lang: \"zh-CN\",\n};\n",
    );
    write(&dir, "docs/index.md", "");

    patch_config(&dir, "docs/.vitepress/config.ts", "title", "新标题").unwrap();
    let text = read(&dir, "docs/.vitepress/config.ts");
    assert!(text.contains("title: \"新标题\", // 站点名"));
    assert!(text.contains("lang: \"zh-CN\","));

    let _ = fs::remove_dir_all(&dir);
}

/// 主题入口这类代码文件不给表单写：只有代码编辑器能动。
#[test]
fn refuses_code_files_that_are_not_config() {
    let dir = sandbox("code");
    fs::create_dir_all(dir.join("docs/.vitepress/theme")).unwrap();
    write(
        &dir,
        "docs/.vitepress/config.ts",
        "export default {\n  title: \"x\",\n};\n",
    );
    write(
        &dir,
        "docs/.vitepress/theme/index.ts",
        "export default {\n  title: \"主题\",\n};\n",
    );
    write(&dir, "docs/index.md", "");

    let result = patch_config(&dir, "docs/.vitepress/theme/index.ts", "title", "新标题").unwrap();
    assert!(!result.applied);
    assert_eq!(result.reason.as_deref(), Some("read_only"));
    assert!(read(&dir, "docs/.vitepress/theme/index.ts").contains("主题"));

    let _ = fs::remove_dir_all(&dir);
}

/// 列表在界面上显示成 `a、b`，写回要还原成多个元素——`[a、b]` 只是一个元素。
#[test]
fn rewrites_lists_item_by_item() {
    let dir = sandbox("list");
    write(&dir, "hugo.toml", "tags = [\"写作\", \"工具\"]\n");

    patch_config(&dir, "hugo.toml", "tags", "写作、工具、生活").unwrap();
    assert!(read(&dir, "hugo.toml").contains("tags = [\"写作\", \"工具\", \"生活\"]"));

    let _ = fs::remove_dir_all(&dir);
}

/// 值里带着原来的引号就换一种，不能写出 `'Don't'` 这种半截字符串。
#[test]
fn switches_quote_style_when_the_value_contains_it() {
    let dir = sandbox("apostrophe");
    fs::create_dir_all(dir.join("docs/.vitepress")).unwrap();
    write(
        &dir,
        "docs/.vitepress/config.ts",
        "export default {\n  title: '旧标题',\n};\n",
    );
    write(&dir, "docs/index.md", "");

    patch_config(&dir, "docs/.vitepress/config.ts", "title", "Don't Panic").unwrap();
    assert!(read(&dir, "docs/.vitepress/config.ts").contains("title: \"Don't Panic\","));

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

/// 自定义站点的 JSON：只改命中的那一行，文件仍是合法 JSON。
#[test]
fn patches_a_json_scalar_and_keeps_the_file_valid() {
    let dir = sandbox("json-scalar");
    write(&dir, "content/a.md", "# a\n");
    write(
        &dir,
        "site.json",
        "{\n  \"title\": \"旧名字\",\n  \"port\": 8080\n}\n",
    );

    let result = patch_config(&dir, "site.json", "title", "新名字").unwrap();
    assert!(result.applied);
    let text = read(&dir, "site.json");
    assert!(text.contains("\"title\": \"新名字\""));
    assert!(text.contains("\"port\": 8080"));
    let parsed: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(parsed["title"], "新名字");

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn patches_a_json_list_and_escapes_quotes() {
    let dir = sandbox("json-list");
    write(&dir, "content/a.md", "# a\n");
    write(
        &dir,
        "site.json",
        "{\n  \"keywords\": [\"写作\", \"工具\"],\n  \"note\": \"旧\"\n}\n",
    );

    patch_config(&dir, "site.json", "keywords", "写作、代码").unwrap();
    let text = read(&dir, "site.json");
    let parsed: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(parsed["keywords"], serde_json::json!(["写作", "代码"]));

    // 值里带双引号：JSON 只认双引号，必须转义而不是换成单引号
    patch_config(&dir, "site.json", "note", "他说\"你好\"").unwrap();
    let text = read(&dir, "site.json");
    let parsed: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(parsed["note"], "他说\"你好\"");

    let _ = fs::remove_dir_all(&dir);
}

/// 数字键里填了非数字：拒绝写回，不留下读不出来的配置。
#[test]
fn refuses_values_that_break_json() {
    let dir = sandbox("json-invalid");
    write(&dir, "content/a.md", "# a\n");
    write(&dir, "site.json", "{\n  \"port\": 8080\n}\n");

    let result = patch_config(&dir, "site.json", "port", "8080px").unwrap();
    assert!(!result.applied);
    assert_eq!(result.reason.as_deref(), Some("invalid_json"));
    assert_eq!(
        read(&dir, "site.json"),
        "{\n  \"port\": 8080\n}\n",
        "被拒绝时文件一个字节都不该动"
    );

    let _ = fs::remove_dir_all(&dir);
}

/// 嵌套 JSON 的点分路径也能改：只动叶子那一行。
#[test]
fn patches_a_nested_json_value() {
    let dir = sandbox("json-nested");
    write(&dir, "src/content/a.md", "# a\n");
    write(
        &dir,
        "public/config.json",
        "{\n  \"profile\": {\n    \"name\": \"旧名字\",\n    \"role\": \"开发者\"\n  }\n}\n",
    );

    let result = patch_config(&dir, "public/config.json", "profile.name", "新名字").unwrap();
    assert!(result.applied);

    let text = read(&dir, "public/config.json");
    let parsed: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(parsed["profile"]["name"], "新名字");
    assert_eq!(parsed["profile"]["role"], "开发者");

    let _ = fs::remove_dir_all(&dir);
}

/// JSON 没有行尾注释：值里的 ` #`、` //` 是正文，不能被当注释切掉。
#[test]
fn keeps_hash_and_slashes_inside_json_strings() {
    let dir = sandbox("json-markers");
    write(&dir, "src/content/a.md", "# a\n");
    write(
        &dir,
        "public/config.json",
        "{\n  \"note\": \"旧\",\n  \"url\": \"https://old.example/\"\n}\n",
    );

    patch_config(&dir, "public/config.json", "note", "标题 # 说明").unwrap();
    patch_config(
        &dir,
        "public/config.json",
        "url",
        "https://new.example/ // 备用",
    )
    .unwrap();

    let parsed: serde_json::Value =
        serde_json::from_str(&read(&dir, "public/config.json")).unwrap();
    assert_eq!(parsed["note"], "标题 # 说明");
    assert_eq!(parsed["url"], "https://new.example/ // 备用");

    let _ = fs::remove_dir_all(&dir);
}

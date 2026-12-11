use super::*;
use std::fs;

fn write(root: &Path, relative: &str, body: &str) {
    let path = root.join(relative);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(path, body).unwrap();
}

fn sandbox(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-config-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn reads_top_level_yaml_with_a_trailing_comment() {
    let text = "title: 我的博客 # 站点名\nbaseURL: \"https://example.org/\"\n";
    assert_eq!(value_at(text, "title").as_deref(), Some("我的博客"));
    assert_eq!(
        value_at(text, "baseURL").as_deref(),
        Some("https://example.org/")
    );
    assert!(value_at(text, "missing").is_none());
}

#[test]
fn reads_one_level_of_yaml_nesting() {
    let text = "params:\n  author: 雷劈树\n  description: 记录写作\npermalink: /posts/:title/\n";
    assert_eq!(value_at(text, "params.author").as_deref(), Some("雷劈树"));
    assert_eq!(
        value_at(text, "params.description").as_deref(),
        Some("记录写作")
    );
}

#[test]
fn reads_toml_tables_and_assignments() {
    let text = "baseURL = \"https://example.org/\"\n\n[pagination]\n  pagerSize = 10\n";
    assert_eq!(
        value_at(text, "baseURL").as_deref(),
        Some("https://example.org/")
    );
    assert_eq!(
        value_at(text, "pagination.pagerSize").as_deref(),
        Some("10")
    );
}

#[test]
fn reads_json_and_typescript_objects() {
    let json = "{\n  \"title\": \"我的站点\",\n  \"i18n\": {\n    \"defaultLocale\": \"zh-Hans\"\n  }\n}\n";
    assert_eq!(value_at(json, "title").as_deref(), Some("我的站点"));
    assert_eq!(
        value_at(json, "i18n.defaultLocale").as_deref(),
        Some("zh-Hans")
    );

    let ts = "export default {\n  title: \"写作手册\",\n  themeConfig: {\n    sidebar: { \"/guide/\": [] },\n  },\n};\n";
    assert_eq!(value_at(ts, "title").as_deref(), Some("写作手册"));
    // 单行对象只标成「块」，不把 `{ ... }` 原样当值吐给界面
    assert_eq!(
        read_at(ts, "themeConfig.sidebar").map(|found| found.value),
        Some(Value::Map(Vec::new()))
    );
    assert_eq!(value_at(ts, "themeConfig.sidebar"), None);
}

/// 同一个键在顶层与嵌套里都出现时，取缩进最浅的那个：
/// `themeConfig.navbar.title` 不能盖掉站点的 `title`。
#[test]
fn shallowest_match_wins() {
    let ts = "export default {\n  title: \"站点名\",\n  themeConfig: {\n    navbar: {\n      title: \"导航名\",\n    },\n  },\n};\n";
    assert_eq!(value_at(ts, "title").as_deref(), Some("站点名"));
}

#[test]
fn site_config_maps_the_dictionary_onto_real_files() {
    let dir = sandbox("hugo");
    write(
        &dir,
        "hugo.toml",
        "baseURL = \"https://example.org/\"\ntitle = \"我的博客\"\n",
    );
    write(&dir, "content/posts/a.md", "");
    write(
        &dir,
        "config/_default/params.yaml",
        "author: 雷劈树\ndescription: 记录写作\n",
    );

    let entries = site_config(&dir);
    let base = entries
        .iter()
        .find(|item| item.field.key == "baseURL")
        .unwrap();
    assert_eq!(base.value.as_deref(), Some("https://example.org/"));
    assert_eq!(base.file.as_deref(), Some("hugo.toml"));
    assert!(base.writable);

    // 拆分文件里的键：值来自 params.yaml，不是主配置
    let author = entries
        .iter()
        .find(|item| item.field.key == "params.author")
        .unwrap();
    assert_eq!(author.value.as_deref(), Some("雷劈树"));
    assert_eq!(author.file.as_deref(), Some("config/_default/params.yaml"));

    // 没设置的键给 None，而不是空字符串
    let drafts = entries
        .iter()
        .find(|item| item.field.key == "buildDrafts")
        .unwrap();
    assert!(drafts.value.is_none());

    let _ = fs::remove_dir_all(&dir);
}

/// TS 配置与 YAML 一样走表单：键值仍然写成 `key: value`，行级补丁改得动。
#[test]
fn typescript_values_are_form_editable() {
    let dir = sandbox("vitepress");
    write(
        &dir,
        "docs/.vitepress/config.ts",
        "export default {\n  title: \"写作手册\",\n  base: \"/\",\n};\n",
    );
    write(&dir, "docs/index.md", "");

    let entries = site_config(&dir);
    let title = entries
        .iter()
        .find(|item| item.field.key == "title")
        .unwrap();
    assert_eq!(title.value.as_deref(), Some("写作手册"));
    assert_eq!(title.shape, ConfigShape::Scalar);
    assert!(title.writable);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn resolves_three_levels_deep() {
    let text =
        "[markup]\n  [markup.goldmark]\n    [markup.goldmark.renderer]\n      unsafe = true\n";
    assert_eq!(
        value_at(text, "markup.goldmark.renderer.unsafe").as_deref(),
        Some("true")
    );
}

#[test]
fn pretty_prints_lists_and_keeps_empty_ones_visible() {
    assert_eq!(
        value_at("tags: [a, \"b\", c]\n", "tags").as_deref(),
        Some("a、b、c")
    );
    assert_eq!(value_at("tags: []\n", "tags").as_deref(), Some("[]"));
}

/// 换行写的列表以前读成"未设置"，卡片上就是一个空的列表键。
#[test]
fn reads_block_lists() {
    let text = "tags:\n  - 写作\n  - 工具\npermalink: /p/:title/\n";
    assert_eq!(value_at(text, "tags").as_deref(), Some("写作、工具"));
}

/// 块只给子键，不给 `{ a, b }`。
#[test]
fn blocks_report_child_keys_instead_of_braces() {
    let text = "params:\n  author: 雷劈树\n  description: 记录写作\n  links:\n    github: x\n";
    assert_eq!(
        read_at(text, "params").map(|found| found.value),
        Some(Value::Map(vec![
            "author".to_string(),
            "description".to_string(),
            "links".to_string()
        ]))
    );
}

/// 块形式的值读得出来，但行级补丁改不动：界面不该给它一个输入框。
#[test]
fn block_values_are_not_inline() {
    let text = "tags:\n  - 写作\n  - 工具\nparams:\n  author: 雷劈树\n";
    assert!(!read_at(text, "tags").unwrap().inline);
    assert!(!read_at(text, "params").unwrap().inline);
    assert!(read_at(text, "params.author").unwrap().inline);
}

/// 列表里放对象（导航项）是结构，不是"一行能改的列表"。
#[test]
fn object_arrays_are_blocks() {
    let text = "nav: [{ text: \"指南\", link: \"/guide/\" }]\n";
    assert_eq!(
        read_at(text, "nav").map(|found| found.value),
        Some(Value::Map(Vec::new()))
    );
}

/// 只有块头、下面空着：算未设置，别显示成"空结构"。
#[test]
fn empty_block_header_is_absent() {
    assert_eq!(read_at("title:\nbaseURL: x\n", "title"), None);
}

#[test]
fn top_keys_understand_toml_tables() {
    let text =
        "baseURL = \"x\"\n\n[markup.goldmark]\n  unsafe = true\n\n[params]\n  author = \"y\"\n";
    assert_eq!(
        top_keys(text),
        vec![
            "baseURL".to_string(),
            "markup".to_string(),
            "params".to_string()
        ]
    );
}

/// 自定义站点的 JSON：顶层键出卡片，按原键名显示，不猜语义。
#[test]
fn custom_site_json_keys_become_cards() {
    let dir = sandbox("custom-cards");
    write(&dir, "content/a.md", "# a\n");
    write(
        &dir,
        "site.json",
        "{\n  \"title\": \"我的站点\",\n  \"baseURL\": \"https://example.org/\",\n  \"port\": 8080,\n  \"tags\": [\"写作\", \"工具\"],\n  \"extra\": \"自定义\",\n  \"params\": {\n    \"author\": \"雷劈树\"\n  }\n}\n",
    );

    let entries = site_config(&dir);
    let by_key = |key: &str| entries.iter().find(|item| item.field.key == key).unwrap();

    let title = by_key("title");
    assert!(!title.known);
    assert_eq!(title.field.label, "");
    assert_eq!(title.field.summary, "");
    assert_eq!(title.value.as_deref(), Some("我的站点"));
    assert_eq!(title.file.as_deref(), Some("site.json"));
    assert!(title.writable);

    // 自定义站点没有字典：`baseURL` 也只是原键名，不套用任何框架的解释
    let base = by_key("baseURL");
    assert!(!base.known);
    assert_eq!(base.field.label, "");

    let extra = by_key("extra");
    assert!(!extra.known);
    assert_eq!(extra.field.label, "");
    assert_eq!(extra.value.as_deref(), Some("自定义"));
    assert!(extra.writable);

    let tags = by_key("tags");
    assert_eq!(tags.shape, ConfigShape::List);
    assert_eq!(tags.value.as_deref(), Some("写作、工具"));
    assert!(tags.writable);

    // 嵌套对象展开成叶子卡片，父块不再单独占一张
    let author = by_key("params.author");
    assert_eq!(author.value.as_deref(), Some("雷劈树"));
    assert!(author.writable);
    assert!(entries.iter().all(|item| item.field.key != "params"));

    let _ = fs::remove_dir_all(&dir);
}

/// 单行 JSON 能读出来，但不给输入框：行级补丁找不到值的边界。
#[test]
fn single_line_json_is_read_only() {
    let dir = sandbox("custom-minified");
    write(&dir, "content/a.md", "# a\n");
    write(&dir, "site.json", "{\"title\": \"x\", \"port\": 8080}\n");

    let entries = site_config(&dir);
    let title = entries
        .iter()
        .find(|item| item.field.key == "title")
        .unwrap();
    assert_eq!(title.value.as_deref(), Some("x"));
    assert!(!title.writable);

    let _ = fs::remove_dir_all(&dir);
}

/// 框架的 JSON 配置也走解析：Hugo 的 `hugo.json` 与 TOML / YAML 同一套卡片。
#[test]
fn framework_json_configs_are_parsed_not_guessed() {
    let dir = sandbox("hugo-json");
    write(&dir, "content/a.md", "# a\n");
    write(
        &dir,
        "hugo.json",
        "{\n  \"title\": \"我的博客\",\n  \"baseURL\": \"https://example.org/\",\n  \"params\": {\n    \"author\": \"雷劈树\"\n  }\n}\n",
    );

    let entries = site_config(&dir);
    let title = entries
        .iter()
        .find(|item| item.field.key == "title")
        .unwrap();
    assert_eq!(title.value.as_deref(), Some("我的博客"));
    assert_eq!(title.field.label, "config.hugo.title");
    assert!(title.known);
    assert!(title.writable);

    let author = entries
        .iter()
        .find(|item| item.field.key == "params.author")
        .unwrap();
    assert_eq!(author.value.as_deref(), Some("雷劈树"));
    assert!(author.writable);

    let _ = fs::remove_dir_all(&dir);
}

/// 嵌套 JSON 展开成点分卡片：`profile.name` 可改，对象数组仍是分组。
#[test]
fn nested_json_configs_become_dotted_cards() {
    let dir = sandbox("custom-nested");
    write(&dir, "src/content/a.md", "# a\n");
    write(
        &dir,
        "public/config.json",
        "{\n  \"profile\": {\n    \"name\": \"雷劈树\",\n    \"avatar\": \"assets/avatar.png\"\n  },\n  \"social\": [{ \"id\": \"github\" }]\n}\n",
    );

    let entries = site_config(&dir);
    let by_key = |key: &str| entries.iter().find(|item| item.field.key == key).unwrap();

    let name = by_key("profile.name");
    assert_eq!(name.value.as_deref(), Some("雷劈树"));
    assert_eq!(name.file.as_deref(), Some("public/config.json"));
    assert!(name.writable);
    assert!(!name.known);

    // 自定义站点不猜语义：`profile.avatar` 也只有原键名
    let avatar = by_key("profile.avatar");
    assert!(!avatar.known);
    assert_eq!(avatar.field.label, "");

    let social = by_key("social");
    assert_eq!(social.shape, ConfigShape::Map);
    assert!(!social.writable);

    let _ = fs::remove_dir_all(&dir);
}

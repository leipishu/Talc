use super::*;
use std::fs;

fn sandbox(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-profile-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn touch(root: &Path, relative: &str) {
    let path = root.join(relative);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(path, "").unwrap();
}

fn config_at<'a>(profile: &'a SiteProfile, path: &str) -> Option<&'a ConfigFile> {
    profile.configs.iter().find(|item| item.path == path)
}

#[test]
fn detects_hexo_and_its_external_theme_config() {
    let dir = sandbox("hexo");
    touch(&dir, "_config.yml");
    touch(&dir, "_config.next.yml");
    touch(&dir, "source/_posts/a.md");
    touch(&dir, "scaffolds/post.md");

    let profile = detect(&dir).unwrap();
    assert_eq!(profile.id, "hexo");
    assert_eq!(profile.roots[0].path, "source/_posts");
    assert_eq!(profile.roots[0].kind, RootKind::Blog);
    assert_eq!(profile.template.as_deref(), Some("scaffolds/post.md"));
    assert_eq!(profile.sections.bundle, BundleRule::SiblingStem);

    let theme = config_at(&profile, "_config.next.yml").unwrap();
    assert_eq!(theme.role, ConfigRole::Theme);
    assert!(theme.writable);

    let categories = profile
        .taxonomies
        .iter()
        .find(|item| item.key == "categories")
        .unwrap();
    assert!(categories.hierarchical);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn requires_content_dir_for_hugo() {
    let dir = sandbox("hugo-gate");
    touch(&dir, "hugo.toml");
    assert!(detect(&dir).is_none());
    fs::create_dir_all(dir.join("content")).unwrap();
    assert_eq!(detect(&dir).unwrap().id, "hugo");
    let _ = fs::remove_dir_all(&dir);
}

/// 拆分配置不按文件名白名单：`config/_default/` 与环境目录下的每个文件都要出现，
/// 否则用户界面上根本看不到它们。
#[test]
fn hugo_lists_every_split_config_and_environment_dir() {
    let dir = sandbox("hugo-env");
    touch(&dir, "config.yaml");
    touch(&dir, "content/a.md");
    touch(&dir, "config/_default/params.yaml");
    touch(&dir, "config/_default/security.yaml");
    touch(&dir, "config/production/params.yaml");

    let profile = detect(&dir).unwrap();
    assert_eq!(profile.marker, "config.yaml");
    for path in [
        "config/_default/params.yaml",
        "config/_default/security.yaml",
        "config/production/params.yaml",
    ] {
        let file = config_at(&profile, path).unwrap();
        assert!(file.writable, "{path} 应该可写");
    }
    let _ = fs::remove_dir_all(&dir);
}

/// VitePress 允许把 config.ts 拆成 `.vitepress/config/` 下的几个文件。
#[test]
fn vitepress_lists_split_config_files() {
    let dir = sandbox("vitepress-split");
    touch(&dir, "docs/.vitepress/config.ts");
    touch(&dir, "docs/.vitepress/config/nav.ts");
    touch(&dir, "docs/index.md");

    let profile = detect(&dir).unwrap();
    let nav = config_at(&profile, "docs/.vitepress/config/nav.ts").unwrap();
    assert_eq!(nav.role, ConfigRole::Site);
    assert!(nav.writable);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn hugo_lists_split_configs_data_and_archetype() {
    let dir = sandbox("hugo");
    touch(&dir, "hugo.toml");
    touch(&dir, "content/posts/a.md");
    touch(&dir, "config/_default/params.yaml");
    touch(&dir, "config/_default/menus.yaml");
    touch(&dir, "data/authors.yaml");
    touch(&dir, "i18n/zh.yaml");
    touch(&dir, "themes/paper/hugo.toml");
    touch(&dir, "archetypes/default.md");

    let profile = detect(&dir).unwrap();
    assert_eq!(profile.front_matter, "toml");
    assert_eq!(profile.template.as_deref(), Some("archetypes/default.md"));
    assert_eq!(profile.sections.descriptor_names, vec!["_index.md"]);
    assert_eq!(profile.sections.order_key.as_deref(), Some("weight"));
    assert_eq!(profile.sections.defaults_key.as_deref(), Some("cascade"));
    assert_eq!(profile.sections.bundle, BundleRule::LeafIndex);

    assert_eq!(
        config_at(&profile, "config/_default/params.yaml")
            .unwrap()
            .role,
        ConfigRole::Theme
    );
    assert_eq!(
        config_at(&profile, "config/_default/menus.yaml")
            .unwrap()
            .role,
        ConfigRole::Theme
    );
    assert_eq!(
        config_at(&profile, "data/authors.yaml").unwrap().role,
        ConfigRole::Data
    );
    let i18n = config_at(&profile, "i18n/zh.yaml").unwrap();
    assert_eq!(i18n.role, ConfigRole::I18n);
    // 翻译表也走代码编辑器：标只读等于让它无处可改
    assert!(i18n.writable);

    let theme = config_at(&profile, "themes/paper/hugo.toml").unwrap();
    assert_eq!(theme.role, ConfigRole::Theme);
    assert!(theme.writable);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn vitepress_puts_the_docs_dir_first() {
    let dir = sandbox("vitepress");
    touch(&dir, "docs/.vitepress/config.ts");
    touch(&dir, "docs/index.md");

    let profile = detect(&dir).unwrap();
    assert_eq!(profile.id, "vitepress");
    assert_eq!(profile.roots[0].path, "docs");
    assert_eq!(profile.roots[0].kind, RootKind::Docs);

    let site = config_at(&profile, "docs/.vitepress/config.ts").unwrap();
    assert_eq!(site.parse, ParseMode::Heuristic);
    // 能写（代码编辑器），只是不能走表单
    assert!(site.writable);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn docusaurus_exposes_category_descriptor_and_two_roots() {
    let dir = sandbox("docusaurus");
    touch(&dir, "docusaurus.config.js");
    touch(&dir, "sidebars.js");
    touch(&dir, "blog/tags.yml");
    touch(&dir, "blog/authors.yml");
    touch(&dir, "blog/a.md");
    touch(&dir, "docs/intro.md");

    let profile = detect(&dir).unwrap();
    assert_eq!(profile.roots.len(), 2);
    assert_eq!(profile.roots[0].kind, RootKind::Blog);
    assert_eq!(profile.roots[1].kind, RootKind::Docs);
    assert_eq!(profile.sections.descriptor_names[0], "_category_.json");
    assert_eq!(profile.sections.order_key.as_deref(), Some("position"));
    assert_eq!(profile.sections.bundle, BundleRule::SingleIndex);

    assert_eq!(
        config_at(&profile, "sidebars.js").unwrap().role,
        ConfigRole::Sidebar
    );
    let tags = config_at(&profile, "blog/tags.yml").unwrap();
    assert_eq!(tags.role, ConfigRole::Data);
    assert!(tags.writable);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn astro_reads_the_schema_file() {
    let dir = sandbox("astro");
    touch(&dir, "astro.config.mjs");
    touch(&dir, "src/content.config.ts");
    touch(&dir, "src/content/blog/a.md");

    let profile = detect(&dir).unwrap();
    assert_eq!(profile.id, "astro");
    assert_eq!(profile.roots[0].path, "src/content");
    assert!(profile.sections.descriptor_names.is_empty());

    let schema = config_at(&profile, "src/content.config.ts").unwrap();
    assert_eq!(schema.role, ConfigRole::Schema);
    assert_eq!(schema.format, ConfigFormat::Ts);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn falls_back_to_custom_site_when_markdown_exists() {
    let dir = sandbox("custom");
    fs::create_dir_all(dir.join("content/posts")).unwrap();
    fs::write(dir.join("content/posts/a.md"), "# a\n").unwrap();

    let profile = detect(&dir).unwrap();
    assert_eq!(profile.id, "custom");
    assert_eq!(profile.roots[0].path, "content");
    assert_eq!(profile.roots[0].kind, RootKind::Mixed);

    let _ = fs::remove_dir_all(&dir);
}

/// 自定义站点靠根目录的 JSON 出配置：工具链清单不能混进来。
#[test]
fn custom_site_registers_root_json_configs_only() {
    let dir = sandbox("custom-json");
    fs::create_dir_all(dir.join("content")).unwrap();
    fs::write(dir.join("content/a.md"), "# a\n").unwrap();
    fs::write(dir.join("site.json"), "{\n  \"title\": \"我的站点\"\n}\n").unwrap();
    fs::write(dir.join("package.json"), "{\n  \"name\": \"x\"\n}\n").unwrap();
    fs::write(dir.join("tsconfig.json"), "{}\n").unwrap();
    fs::write(dir.join("readme.txt"), "{}").unwrap();
    fs::write(dir.join("broken.json"), "not json").unwrap();

    let profile = detect(&dir).unwrap();
    assert_eq!(profile.id, "custom");

    let paths: Vec<&str> = profile
        .configs
        .iter()
        .map(|item| item.path.as_str())
        .collect();
    assert_eq!(paths, ["site.json"]);

    let site = config_at(&profile, "site.json").unwrap();
    assert_eq!(site.role, ConfigRole::Site);
    assert_eq!(site.format, ConfigFormat::Json);
    assert_eq!(site.parse, ParseMode::Strict);
    assert!(site.writable);

    let _ = fs::remove_dir_all(&dir);
}

/// 配置不总在根目录：`public/config.json` 是运行期配置，`data/*.json` 是数据表。
#[test]
fn custom_site_picks_up_public_configs_and_data() {
    let dir = sandbox("custom-public");
    fs::create_dir_all(dir.join("src/content")).unwrap();
    fs::write(dir.join("src/content/a.md"), "# a\n").unwrap();
    fs::create_dir_all(dir.join("public")).unwrap();
    fs::write(
        dir.join("public/config.json"),
        "{\n  \"profile\": { \"name\": \"x\" }\n}\n",
    )
    .unwrap();
    fs::write(
        dir.join("public/contributions.json"),
        "{\n  \"total\": 1\n}\n",
    )
    .unwrap();
    fs::create_dir_all(dir.join("data")).unwrap();
    fs::write(dir.join("data/authors.json"), "{\n  \"a\": {}\n}\n").unwrap();

    let profile = detect(&dir).unwrap();
    assert_eq!(profile.id, "custom");

    let paths: Vec<&str> = profile
        .configs
        .iter()
        .map(|item| item.path.as_str())
        .collect();
    assert!(paths.contains(&"public/config.json"));
    // 贡献图数据不是站点设置：名字不像配置就不收
    assert!(!paths.contains(&"public/contributions.json"));
    assert!(paths.contains(&"data/authors.json"));

    let data = config_at(&profile, "data/authors.json").unwrap();
    assert_eq!(data.role, ConfigRole::Data);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn returns_none_for_plain_folder() {
    let dir = sandbox("plain");
    assert!(detect(&dir).is_none());
    let _ = fs::remove_dir_all(&dir);
}

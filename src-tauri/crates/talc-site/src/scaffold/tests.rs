use super::*;
use std::fs;

fn sandbox(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-scaffold-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    dir
}

fn options(root: &Path, framework: &str) -> NewSiteOptions {
    NewSiteOptions {
        root: root.display().to_string(),
        framework: framework.to_string(),
        title: "我的博客".to_string(),
        description: "记录写作与代码".to_string(),
        base_url: "https://example.com/".to_string(),
        author: "张三".to_string(),
        language: "zh-CN".to_string(),
        date: "2026-12-11".to_string(),
        icon: None,
    }
}

/// 每个框架写出来的骨架都必须能被自己的画像认出来。
/// 认不出来就是"建完打不开"，这条断言是这个模块存在的理由。
#[test]
fn every_framework_round_trips_through_detect() {
    for id in FRAMEWORKS {
        let dir = sandbox(id);
        let site = create_site(&options(&dir, id)).unwrap();
        assert_eq!(site.framework, id);
        assert!(site.files > 0, "{id} 没有写出任何文件");

        let profile = detect(&dir).unwrap_or_else(|| unreachable!("{id} 写出来的骨架识别不了"));
        assert_eq!(profile.id, id, "{id} 被识别成了 {}", profile.id);
        assert!(!profile.roots.is_empty(), "{id} 没有内容根");
        let _ = fs::remove_dir_all(&dir);
    }
}

#[test]
fn hugo_ships_a_theme_so_it_can_build() {
    let dir = sandbox("hugo-theme");
    create_site(&options(&dir, "hugo")).unwrap();

    let config = fs::read_to_string(dir.join("hugo.toml")).unwrap();
    assert!(config.contains("theme = \"talc-starter\""));
    assert!(dir
        .join("themes/talc-starter/layouts/_default/baseof.html")
        .is_file());
    assert!(dir.join("content/posts/hello.md").is_file());
    let _ = fs::remove_dir_all(&dir);
}

/// 已经是一个站点的目录要拒绝：再写一遍等于把用户的配置换成模板。
#[test]
fn refuses_to_overwrite_an_existing_site() {
    let dir = sandbox("exists");
    create_site(&options(&dir, "hugo")).unwrap();
    let err = create_site(&options(&dir, "hugo")).unwrap_err();
    assert_eq!(err.code, codes::SITE_EXISTS);
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn rejects_unknown_framework_and_empty_root() {
    let dir = sandbox("unknown");
    let err = create_site(&options(&dir, "wordpress")).unwrap_err();
    assert_eq!(err.code, codes::SITE_UNKNOWN_FRAMEWORK);

    let mut empty = options(&dir, "hugo");
    empty.root = "   ".to_string();
    assert_eq!(create_site(&empty).unwrap_err().code, codes::PATH_EMPTY);
    let _ = fs::remove_dir_all(&dir);
}

/// 图标落到各框架的静态目录，并且 VitePress 的配置里写上 `logo`。
#[test]
fn copies_icon_and_references_it_where_supported() {
    let dir = sandbox("icon");
    let source = dir.join("avatar.png");
    fs::create_dir_all(&dir).unwrap();
    fs::write(&source, b"\x89PNG\r\n\x1a\n").unwrap();

    let mut opts = options(&dir, "vitepress");
    opts.icon = Some(source.display().to_string());
    create_site(&opts).unwrap();

    assert!(dir.join("docs/public/logo.png").is_file());
    let config = fs::read_to_string(dir.join("docs/.vitepress/config.ts")).unwrap();
    assert!(config.contains("logo: \"/logo.png\""));
    let _ = fs::remove_dir_all(&dir);
}

/// 不认识的扩展名当没选过：别把一个 `.exe` 复制成 `logo.exe` 再写进 `<img>`。
#[test]
fn ignores_icons_with_unknown_extension() {
    let dir = sandbox("bad-icon");
    fs::create_dir_all(&dir).unwrap();
    let source = dir.join("setup.exe");
    fs::write(&source, b"MZ").unwrap();

    let mut opts = options(&dir, "hugo");
    opts.icon = Some(source.display().to_string());
    create_site(&opts).unwrap();

    assert!(!dir.join("static/logo.exe").exists());
    assert!(!dir.join("static").join("logo.exe").exists());
    let _ = fs::remove_dir_all(&dir);
}

/// 带引号与反斜杠的标题不能写坏 TOML / YAML。
#[test]
fn escapes_quotes_in_config_values() {
    assert_eq!(toml_string("a\"b\\c"), "\"a\\\"b\\\\c\"");
    assert_eq!(yaml_string("a\"b\\c"), "\"a\\\"b\\\\c\"");
    assert_eq!(yaml_string("line\nbreak"), "\"line break\"");
}

#[test]
fn package_names_are_ascii_and_non_empty() {
    assert_eq!(package_name("我的博客", "fallback"), "fallback");
    assert_eq!(package_name("My Blog 2026", "fallback"), "my-blog-2026");
    assert_eq!(package_name("  ", "fallback"), "fallback");
}

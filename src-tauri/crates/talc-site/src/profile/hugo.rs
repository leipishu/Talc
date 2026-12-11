//! Hugo：`_index.md` 是分节，`index.md` 是文章。

use std::path::Path;

use super::*;

const MARKERS: [&str; 8] = [
    "hugo.toml",
    "hugo.yaml",
    "hugo.yml",
    "hugo.json",
    "config.toml",
    "config.yaml",
    "config.yml",
    "config.json",
];

/// 拆分配置的目录：`config/_default/` 加上按环境的 `config/production/` 等。
/// 文件名决定它属于哪一块（`params` / `menus` 是主题级，其余是站点级）。
fn split_dirs(root: &Path) -> Vec<String> {
    let mut out = Vec::new();
    if exists(root, "config/_default") {
        out.push("config/_default".to_string());
    }
    for env in dirs_in(root, "config") {
        if env != "_default" {
            out.push(format!("config/{env}"));
        }
    }
    out
}

fn split_role(path: &str) -> ConfigRole {
    let stem = path
        .rsplit('/')
        .next()
        .unwrap_or(path)
        .split('.')
        .next()
        .unwrap_or(path);
    if stem == "params" || stem == "menus" {
        ConfigRole::Theme
    } else {
        ConfigRole::Site
    }
}

pub(super) fn detect(root: &Path) -> Option<SiteProfile> {
    let marker = found(root, &MARKERS)?;
    if !all_present(root, &["content"]) {
        return None;
    }

    let mut configs = vec![cfg(
        marker.clone(),
        ConfigRole::Site,
        ParseMode::Strict,
        true,
    )];

    // 不按文件名白名单：`config/_default/` 下还可能有 `security.yaml`、
    // `outputs.toml` 这类文件，漏掉一个，用户就在界面上看不到它。
    for dir in split_dirs(root) {
        for path in files_in(root, &dir, &["yaml", "yml", "toml", "json"]) {
            configs.push(cfg(
                path.clone(),
                split_role(&path),
                ParseMode::Strict,
                true,
            ));
        }
    }

    for path in files_in(root, "data", &["yaml", "yml", "toml", "json"]) {
        configs.push(cfg(path, ConfigRole::Data, ParseMode::Strict, true));
    }
    for path in files_in(root, "i18n", &["yaml", "yml", "toml"]) {
        configs.push(cfg(path, ConfigRole::I18n, ParseMode::Strict, true));
    }

    // 主题自带的默认参数。站点配置能覆盖它，但主题自己也要能改。
    for theme in dirs_in(root, "themes") {
        for name in ["hugo.toml", "hugo.yaml", "hugo.json"] {
            let relative = format!("themes/{theme}/{name}");
            if exists(root, &relative) {
                configs.push(cfg(relative, ConfigRole::Theme, ParseMode::Strict, true));
            }
        }
    }

    let front_matter = if marker.ends_with(".toml") {
        "toml"
    } else {
        "yaml"
    };

    Some(SiteProfile {
        id: "hugo",
        name: "Hugo",
        marker,
        front_matter,
        roots: roots(&[("content", RootKind::Blog)]),
        configs,
        sections: sections(
            &["_index.md"],
            &["index.md"],
            &["title", "linkTitle"],
            Some("weight"),
            Some("cascade"),
            BundleRule::LeafIndex,
        ),
        taxonomies: taxonomies(&[("categories", false), ("tags", false), ("series", false)]),
        template: first_file(root, "archetypes", &["default.md"]),
    })
}

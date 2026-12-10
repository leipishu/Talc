//! Hugo：`_index.md` 是分节，`index.md` 是文章。

use std::path::Path;

use super::*;

const MARKERS: [&str; 6] = [
    "hugo.toml",
    "hugo.yaml",
    "hugo.yml",
    "hugo.json",
    "config.toml",
    "config.yaml",
];

/// `config/_default/` 下的拆分文件：同一个站点的不同分区。
const SPLIT: [&str; 6] = ["hugo", "params", "menus", "languages", "markup", "module"];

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

    for name in SPLIT {
        for ext in ["yaml", "toml", "json"] {
            let relative = format!("config/_default/{name}.{ext}");
            if exists(root, &relative) {
                let role = if name == "params" || name == "menus" {
                    ConfigRole::Theme
                } else {
                    ConfigRole::Site
                };
                configs.push(cfg(relative, role, ParseMode::Strict, true));
            }
        }
    }

    for path in files_in(root, "data", &["yaml", "yml", "toml", "json"]) {
        configs.push(cfg(path, ConfigRole::Data, ParseMode::Strict, true));
    }
    for path in files_in(root, "i18n", &["yaml", "yml", "toml"]) {
        configs.push(cfg(path, ConfigRole::I18n, ParseMode::Strict, false));
    }

    // 主题自带的默认参数：站点配置覆盖它，所以只读。
    for theme in dirs_in(root, "themes") {
        for name in ["hugo.toml", "hugo.yaml", "hugo.json"] {
            let relative = format!("themes/{theme}/{name}");
            if exists(root, &relative) {
                configs.push(cfg(relative, ConfigRole::Theme, ParseMode::Strict, false));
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

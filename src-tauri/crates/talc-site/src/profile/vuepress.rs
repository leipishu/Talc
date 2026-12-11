//! VuePress：目录索引页是 `README.md` 或 `index.md`，两者等价。

use std::path::Path;

use super::*;

const MARKERS: [&str; 5] = [
    ".vuepress/config.js",
    ".vuepress/config.ts",
    ".vuepress/config.mjs",
    "docs/.vuepress/config.js",
    "docs/.vuepress/config.ts",
];

pub(super) fn detect(root: &Path) -> Option<SiteProfile> {
    let marker = found(root, &MARKERS)?;
    let base = if marker.starts_with("docs/") {
        "docs"
    } else {
        "."
    };

    let mut configs = vec![cfg(
        marker.clone(),
        ConfigRole::Site,
        ParseMode::Heuristic,
        true,
    )];

    // 拆分配置目录：VuePress 1 允许 `.vuepress/config/nav.js`、`sidebar.js` 各管一块。
    for path in files_in(
        root,
        &under(base, ".vuepress/config"),
        &["js", "ts", "mjs", "mts"],
    ) {
        configs.push(cfg(path, ConfigRole::Site, ParseMode::Heuristic, true));
    }

    for relative in [
        format!("{base}/.vuepress/theme/index.ts"),
        format!("{base}/.vuepress/theme/index.js"),
    ] {
        if exists(root, &relative) {
            configs.push(cfg(relative, ConfigRole::Theme, ParseMode::ReadOnly, true));
        }
    }

    Some(SiteProfile {
        id: "vuepress",
        name: "VuePress",
        marker,
        front_matter: "yaml",
        roots: roots(&[(base, RootKind::Docs)]),
        configs,
        sections: sections(
            &["index.md", "README.md"],
            &["index.md", "README.md"],
            &["title"],
            None,
            None,
            BundleRule::None,
        ),
        // 博客字段来自 @vuepress/plugin-blog，核心不认；交给字段表兜底。
        taxonomies: Vec::new(),
        template: None,
    })
}

//! VitePress：配置是 TypeScript，只读；目录标题在 `index.md` 与侧栏里各有一份。

use std::path::Path;

use super::*;

const MARKERS: [&str; 6] = [
    ".vitepress/config.ts",
    ".vitepress/config.mts",
    ".vitepress/config.js",
    "docs/.vitepress/config.ts",
    "docs/.vitepress/config.mts",
    "docs/.vitepress/config.js",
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

    // 拆分配置（`.vitepress/config/nav.ts`、`sidebar.ts`）：VitePress 允许把
    // 一份 config.ts 拆成目录，拆开之后每一项都是用户要改的配置。
    for path in files_in(
        root,
        &under(base, ".vitepress/config"),
        &["js", "ts", "mjs", "mts"],
    ) {
        configs.push(cfg(path, ConfigRole::Site, ParseMode::Heuristic, true));
    }

    for relative in [
        format!("{base}/.vitepress/theme/index.ts"),
        format!("{base}/.vitepress/theme/index.js"),
    ] {
        if exists(root, &relative) {
            configs.push(cfg(relative, ConfigRole::Theme, ParseMode::ReadOnly, true));
        }
    }

    for path in files_in(root, &format!("{base}/.vitepress/data"), &["js", "ts"]) {
        if path.contains(".data.") {
            configs.push(cfg(path, ConfigRole::Data, ParseMode::ReadOnly, true));
        }
    }

    Some(SiteProfile {
        id: "vitepress",
        name: "VitePress",
        marker,
        front_matter: "yaml",
        roots: roots(&[(base, RootKind::Docs)]),
        configs,
        sections: sections(
            &["index.md"],
            &["index.md"],
            &["title"],
            None,
            None,
            BundleRule::None,
        ),
        // tags / categories 只有挂了博客插件才存在，不写进核心字段表。
        taxonomies: Vec::new(),
        template: None,
    })
}

//! Astro：唯一能读出字段表的框架——schema 在 `content.config.ts` 里。

use std::path::Path;

use super::*;

const MARKERS: [&str; 4] = [
    "astro.config.mjs",
    "astro.config.ts",
    "astro.config.js",
    "astro.config.mts",
];

/// Astro 5 起的正式路径在前，旧项目仍是 `src/content/config.ts`。
const SCHEMAS: [&str; 4] = [
    "src/content.config.ts",
    "src/content/config.ts",
    "src/content.config.mjs",
    "src/content.config.js",
];

pub(super) fn detect(root: &Path) -> Option<SiteProfile> {
    let marker = found(root, &MARKERS)?;

    let mut configs = vec![cfg(
        marker.clone(),
        ConfigRole::Site,
        ParseMode::Heuristic,
        true,
    )];

    if let Some(schema) = found(root, &SCHEMAS) {
        configs.push(cfg(schema, ConfigRole::Schema, ParseMode::Heuristic, true));
    }

    for path in files_in(root, "src/data", &["yaml", "yml", "json"]) {
        configs.push(cfg(path, ConfigRole::Data, ParseMode::Strict, true));
    }

    let mut content = Vec::new();
    if exists(root, "src/content") {
        content.push(("src/content", RootKind::Blog));
    }
    if exists(root, "src/pages") {
        content.push(("src/pages", RootKind::Pages));
    }
    if content.is_empty() {
        content.push(("src/pages", RootKind::Pages));
    }

    Some(SiteProfile {
        id: "astro",
        name: "Astro",
        marker,
        front_matter: "yaml",
        roots: roots(&content),
        configs,
        // 目录没有原生描述符，标题只能退回 `index.md` 或目录名。
        sections: sections(&[], &["index.md"], &["title"], None, None, BundleRule::None),
        // 分类完全由 zod schema 决定，核心不预设。
        taxonomies: Vec::new(),
        template: None,
    })
}

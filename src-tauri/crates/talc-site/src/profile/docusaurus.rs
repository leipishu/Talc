//! Docusaurus：`_category_.yml` 是目录描述符，`blog/` 与 `docs/` 是两套字段。

use std::path::Path;

use super::*;

const MARKERS: [&str; 3] = [
    "docusaurus.config.js",
    "docusaurus.config.ts",
    "docusaurus.config.mjs",
];

pub(super) fn detect(root: &Path) -> Option<SiteProfile> {
    let marker = found(root, &MARKERS)?;

    let mut configs = vec![cfg(
        marker.clone(),
        ConfigRole::Site,
        ParseMode::Heuristic,
        true,
    )];

    for name in ["sidebars.js", "sidebars.ts"] {
        if exists(root, name) {
            configs.push(cfg(name, ConfigRole::Sidebar, ParseMode::ReadOnly, true));
        }
    }

    // 这两张表是 front-matter 的引用源（`authors: [slorber]`、`tags: [releases]`）。
    for name in [
        "blog/authors.yml",
        "blog/authors.yaml",
        "blog/tags.yml",
        "blog/tags.yaml",
    ] {
        if exists(root, name) {
            configs.push(cfg(name, ConfigRole::Data, ParseMode::Strict, true));
        }
    }

    for dir in ["blog", "docs"] {
        if exists(root, dir) {
            for path in files_in(root, &format!("{dir}/i18n"), &["yml", "yaml", "json"]) {
                configs.push(cfg(path, ConfigRole::I18n, ParseMode::Strict, true));
            }
        }
    }

    let mut content = Vec::new();
    if exists(root, "blog") {
        content.push(("blog", RootKind::Blog));
    }
    if exists(root, "docs") {
        content.push(("docs", RootKind::Docs));
    }
    if content.is_empty() {
        content.push(("blog", RootKind::Blog));
    }

    Some(SiteProfile {
        id: "docusaurus",
        name: "Docusaurus",
        marker,
        front_matter: "yaml",
        roots: roots(&content),
        configs,
        sections: sections(
            &["_category_.json", "_category_.yml", "_category_.yaml"],
            &["index.md", "README.md"],
            &["label", "title"],
            Some("position"),
            None,
            BundleRule::SingleIndex,
        ),
        taxonomies: taxonomies(&[("tags", false)]),
        template: None,
    })
}

//! 自建站点：没有框架标记，但某个目录里确实是一堆 Markdown。

use std::path::Path;

use super::*;

const CUSTOM_ROOTS: [&str; 8] = [
    "content",
    "posts",
    "articles",
    "blog",
    "docs",
    "src/content",
    "src/posts",
    "source/_posts",
];

fn has_markdown(dir: &Path) -> bool {
    fn scan(dir: &Path, depth: usize) -> bool {
        if depth > 2 {
            return false;
        }
        let Ok(entries) = std::fs::read_dir(dir) else {
            return false;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || name == "node_modules" {
                continue;
            }
            if path.is_file() && (name.ends_with(".md") || name.ends_with(".mdx")) {
                return true;
            }
            if path.is_dir() && scan(&path, depth + 1) {
                return true;
            }
        }
        false
    }
    scan(dir, 0)
}

pub(super) fn detect(root: &Path) -> Option<SiteProfile> {
    let found = CUSTOM_ROOTS
        .iter()
        .find(|dir| has_markdown(&root.join(dir)))?;

    Some(SiteProfile {
        id: "custom",
        name: "自定义站点",
        marker: found.to_string(),
        front_matter: "yaml",
        roots: roots(&[(found, RootKind::Mixed)]),
        configs: Vec::new(),
        sections: sections(
            &["index.md"],
            &["index.md"],
            &["title"],
            None,
            None,
            BundleRule::None,
        ),
        taxonomies: taxonomies(&[("categories", false), ("tags", false)]),
        template: None,
    })
}

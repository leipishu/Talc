//! Static site detection.
//!
//! Detection is intentionally shallow: marker files plus a content directory.
//! Everything framework-specific (front matter schema, preview command) is read
//! from a declarative profile later, so adding a framework never touches this
//! module's call sites.

mod articles;
mod check;
mod new_article;
mod search;

pub use articles::{list_articles, Article};
pub use check::{check, Issue};
pub use new_article::create_article;
pub use search::{search_articles, ArticleHit, ArticleSearch};

use std::path::Path;

use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct SiteProfile {
    pub id: &'static str,
    pub name: &'static str,
    pub content_roots: Vec<String>,
    /// `yaml`, `toml`, `json` or `none`.
    pub front_matter: &'static str,
    /// The file that made the detection succeed, shown in the sidebar.
    pub marker: String,
}

fn found(root: &Path, names: &[&str]) -> Option<String> {
    names
        .iter()
        .find(|name| root.join(name).exists())
        .map(|name| (*name).to_string())
}

fn all_present(root: &Path, names: &[&str]) -> bool {
    names.iter().all(|name| root.join(name).exists())
}

fn profile(
    id: &'static str,
    name: &'static str,
    roots: &[&str],
    front_matter: &'static str,
    marker: String,
) -> SiteProfile {
    SiteProfile {
        id,
        name,
        content_roots: roots.iter().map(|root| (*root).to_string()).collect(),
        front_matter,
        marker,
    }
}

fn detect_vitepress(root: &Path) -> Option<SiteProfile> {
    let marker = found(
        root,
        &[
            ".vitepress/config.ts",
            ".vitepress/config.mts",
            ".vitepress/config.js",
            "docs/.vitepress/config.ts",
            "docs/.vitepress/config.mts",
            "docs/.vitepress/config.js",
        ],
    )?;
    let base = if marker.starts_with("docs/") {
        "docs"
    } else {
        "."
    };
    Some(profile("vitepress", "VitePress", &[base], "yaml", marker))
}

fn detect_astro(root: &Path) -> Option<SiteProfile> {
    let marker = found(
        root,
        &["astro.config.mjs", "astro.config.ts", "astro.config.js"],
    )?;
    Some(profile(
        "astro",
        "Astro",
        &["src/content", "src/pages"],
        "yaml",
        marker,
    ))
}

fn detect_hugo(root: &Path) -> Option<SiteProfile> {
    let marker = found(
        root,
        &[
            "hugo.toml",
            "hugo.yaml",
            "hugo.json",
            "config.toml",
            "config.yaml",
        ],
    )?;
    if !all_present(root, &["content"]) {
        return None;
    }
    let front_matter = if marker.ends_with(".toml") {
        "toml"
    } else {
        "yaml"
    };
    Some(profile("hugo", "Hugo", &["content"], front_matter, marker))
}

fn detect_hexo(root: &Path) -> Option<SiteProfile> {
    let marker = found(root, &["_config.yml"])?;
    if !all_present(root, &["source/_posts"]) {
        return None;
    }
    Some(profile(
        "hexo",
        "Hexo",
        &["source/_posts", "source/_drafts"],
        "yaml",
        marker,
    ))
}

fn detect_vuepress(root: &Path) -> Option<SiteProfile> {
    let marker = found(
        root,
        &[
            ".vuepress/config.js",
            ".vuepress/config.ts",
            "docs/.vuepress/config.js",
        ],
    )?;
    let base = if marker.starts_with("docs/") {
        "docs"
    } else {
        "."
    };
    Some(profile("vuepress", "VuePress", &[base], "yaml", marker))
}

fn detect_docusaurus(root: &Path) -> Option<SiteProfile> {
    let marker = found(root, &["docusaurus.config.js", "docusaurus.config.ts"])?;
    Some(profile(
        "docusaurus",
        "Docusaurus",
        &["blog", "docs"],
        "yaml",
        marker,
    ))
}

/// 自建站点：没有框架标记，但某个目录里确实是一堆 Markdown。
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

fn detect_custom(root: &Path) -> Option<SiteProfile> {
    let found = CUSTOM_ROOTS
        .iter()
        .find(|dir| has_markdown(&root.join(dir)))?;
    Some(profile(
        "custom",
        "自定义站点",
        &[found],
        "yaml",
        found.to_string(),
    ))
}

/// Try every detector in priority order and return the first hit.
pub fn detect(root: &Path) -> Option<SiteProfile> {
    detect_vitepress(root)
        .or_else(|| detect_astro(root))
        .or_else(|| detect_hugo(root))
        .or_else(|| detect_hexo(root))
        .or_else(|| detect_vuepress(root))
        .or_else(|| detect_docusaurus(root))
        .or_else(|| detect_custom(root))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::fs;

    fn sandbox(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-site-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn detects_hexo() {
        let dir = sandbox("hexo");
        fs::write(dir.join("_config.yml"), "title: x\n").unwrap();
        fs::create_dir_all(dir.join("source/_posts")).unwrap();
        let profile = detect(&dir).unwrap();
        assert_eq!(profile.id, "hexo");
        assert_eq!(profile.content_roots[0], "source/_posts");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn requires_content_dir_for_hugo() {
        let dir = sandbox("hugo");
        fs::write(dir.join("hugo.toml"), "").unwrap();
        assert!(detect(&dir).is_none());
        fs::create_dir_all(dir.join("content")).unwrap();
        assert_eq!(detect(&dir).unwrap().id, "hugo");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn detects_astro_before_generic() {
        let dir = sandbox("astro");
        fs::write(dir.join("astro.config.mjs"), "export default {}\n").unwrap();
        let profile = detect(&dir).unwrap();
        assert_eq!(profile.id, "astro");
        assert_eq!(profile.front_matter, "yaml");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn falls_back_to_custom_site_when_markdown_exists() {
        let dir = sandbox("custom");
        fs::create_dir_all(dir.join("content/posts")).unwrap();
        fs::write(dir.join("content/posts/a.md"), "# a\n").unwrap();
        let profile = detect(&dir).unwrap();
        assert_eq!(profile.id, "custom");
        assert_eq!(profile.content_roots[0], "content");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn returns_none_for_plain_folder() {
        let dir = sandbox("plain");
        assert!(detect(&dir).is_none());
        let _ = fs::remove_dir_all(&dir);
    }
}

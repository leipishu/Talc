//! Article inventory for blog repositories.
//!
//! A blog is a set of articles, not a set of files: the sidebar groups by
//! draft/published state and shows the front-matter title, never the filename.

use std::path::{Path, PathBuf};

use serde::Serialize;
use talc_md::{fields, list_value, split};

use crate::detect;

const MAX_DEPTH: usize = 6;
const MAX_ARTICLES: usize = 2_000;
const MAX_BYTES: u64 = 512 * 1024;

#[derive(Debug, Clone, Serialize)]
pub struct Article {
    /// Path relative to the repository root, with `/` separators.
    pub path: String,
    pub title: String,
    pub date: String,
    pub draft: bool,
    pub tags: Vec<String>,
}

fn first_heading(body: &str) -> Option<String> {
    body.lines()
        .find(|line| line.trim_start().starts_with("# "))
        .map(|line| {
            line.trim_start()
                .trim_start_matches("# ")
                .trim()
                .to_string()
        })
}

fn read_article(root: &Path, path: &Path) -> Option<Article> {
    let meta = path.metadata().ok()?;
    if meta.len() > MAX_BYTES {
        return None;
    }
    let raw = std::fs::read_to_string(path).ok()?;
    let front = split(&raw);
    let pairs = fields(&front.inner);

    let find = |key: &str| {
        pairs
            .iter()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value.clone())
    };

    let title = find("title")
        .filter(|value| !value.is_empty())
        .or_else(|| first_heading(&front.body))
        .unwrap_or_else(|| {
            path.file_stem()
                .map(|stem| stem.to_string_lossy().to_string())
                .unwrap_or_default()
        });

    let relative = path
        .strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/");

    Some(Article {
        path: relative,
        title,
        date: find("date").unwrap_or_default(),
        draft: find("draft").map(|value| value == "true").unwrap_or(false),
        tags: find("tags")
            .map(|value| list_value(&value))
            .unwrap_or_default(),
    })
}

fn walk(root: &Path, dir: &Path, depth: usize, out: &mut Vec<Article>) {
    if depth > MAX_DEPTH || out.len() >= MAX_ARTICLES {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };

    let mut children: Vec<PathBuf> = entries.flatten().map(|entry| entry.path()).collect();
    children.sort();

    for path in children {
        let name = path
            .file_name()
            .map(|value| value.to_string_lossy().to_string())
            .unwrap_or_default();

        if path.is_dir() {
            if name.starts_with('.') || name == "node_modules" {
                continue;
            }
            walk(root, &path, depth + 1, out);
            continue;
        }
        if name.ends_with(".md") || name.ends_with(".mdx") {
            if let Some(article) = read_article(root, &path) {
                out.push(article);
            }
        }
    }
}

/// Every markdown file under the detected content roots, newest first.
pub fn list_articles(root: &Path) -> Vec<Article> {
    let roots = detect(root)
        .map(|profile| profile.content_roots)
        .unwrap_or_else(|| vec![".".to_string()]);

    let mut out = Vec::new();
    for entry in roots {
        let dir = root.join(&entry);
        if dir.is_dir() {
            walk(root, &dir, 0, &mut out);
        }
    }

    out.sort_by(|a, b| b.date.cmp(&a.date).then_with(|| a.title.cmp(&b.title)));
    out
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::fs;

    fn sandbox(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-articles-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("source/_posts")).unwrap();
        fs::write(dir.join("_config.yml"), "title: x\n").unwrap();
        dir
    }

    #[test]
    fn reads_front_matter_fields() {
        let dir = sandbox("fields");
        fs::write(
            dir.join("source/_posts/a.md"),
            "---\ntitle: 第一篇\ndate: 2026-11-30\ndraft: true\ntags: [工具, 写作]\n---\n\n正文\n",
        )
        .unwrap();

        let list = list_articles(&dir);
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].title, "第一篇");
        assert!(list[0].draft);
        assert_eq!(list[0].tags, vec!["工具", "写作"]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn falls_back_to_first_heading() {
        let dir = sandbox("heading");
        fs::write(dir.join("source/_posts/b.md"), "# 从标题取\n\n正文\n").unwrap();

        let list = list_articles(&dir);
        assert_eq!(list[0].title, "从标题取");
        assert!(!list[0].draft);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn sorts_newest_first() {
        let dir = sandbox("sort");
        fs::write(
            dir.join("source/_posts/old.md"),
            "---\ntitle: 旧\ndate: 2026-01-01\n---\n",
        )
        .unwrap();
        fs::write(
            dir.join("source/_posts/new.md"),
            "---\ntitle: 新\ndate: 2026-11-30\n---\n",
        )
        .unwrap();

        let list = list_articles(&dir);
        assert_eq!(list[0].title, "新");
        let _ = fs::remove_dir_all(&dir);
    }
}

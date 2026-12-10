//! 站点级检查：单篇文档之外，只有把整个仓库放在一起才看得出来的问题。
//!
//! 与 `check`（单文档）分开：那个回答「这一篇有没有写坏」，这个回答
//! 「这个仓库会不会构建失败 / 链接失效」。两者都只读。
//!
//! 文案不在 Rust 里：`code` 是稳定的点分标识，界面翻 `site.issue.<code>`，
//! `detail` 只放具体的键名或文件名。

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

use std::collections::BTreeSet;
use std::path::Path;

use serde::Serialize;
use talc_md::{fields, list_value, split};
use ts_rs::TS;

use crate::profile::detect;

const MAX_DEPTH: usize = 6;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct SiteIssue {
    /// `error` / `warn` / `note`
    pub level: &'static str,
    /// `descriptor_conflict` / `undefined_author` / `undefined_tag`
    pub code: &'static str,
    /// 相对仓库根，`/` 分隔。指向出问题的文件或目录。
    pub path: String,
    /// 具体是哪个键 / 哪个文件，界面拼在文案后面。
    pub detail: String,
}

fn rel(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

fn skip(name: &str) -> bool {
    name.starts_with('.') || name == "node_modules"
}

/// Hugo 的 `_index.md`（分节）与 `index.md`（文章）同层并存时，只有一个会生效，
/// 另一个的内容会静默消失。这是最难自己发现的一类错。
fn walk_conflicts(root: &Path, dir: &Path, depth: usize, out: &mut Vec<SiteIssue>) {
    if depth > MAX_DEPTH {
        return;
    }
    if dir.join("_index.md").is_file() && dir.join("index.md").is_file() {
        out.push(SiteIssue {
            level: "warn",
            code: "descriptor_conflict",
            path: rel(root, dir),
            detail: "_index.md / index.md".to_string(),
        });
    }

    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let is_dir = entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false);
        if !is_dir || skip(&name) {
            continue;
        }
        walk_conflicts(root, &entry.path(), depth + 1, out);
    }
}

/// YAML 表（`authors.yml` / `tags.yml`）的顶层键。
fn table_keys(path: &Path) -> BTreeSet<String> {
    let Ok(text) = std::fs::read_to_string(path) else {
        return BTreeSet::new();
    };
    text.lines()
        .filter_map(|line| {
            if line.starts_with(' ') || line.trim().is_empty() || line.trim_start().starts_with('#')
            {
                return None;
            }
            let (name, _) = line.split_once(':')?;
            let name = name.trim().trim_matches('"');
            (!name.is_empty()).then(|| name.to_string())
        })
        .collect()
}

fn first_existing(root: &Path, names: &[&str]) -> Option<std::path::PathBuf> {
    names
        .iter()
        .map(|name| root.join(name))
        .find(|path| path.is_file())
}

/// 文章的 front-matter 引用了一个不存在的作者 / 标签。
fn check_references(root: &Path, out: &mut Vec<SiteIssue>) {
    let authors = first_existing(root, &["blog/authors.yml", "blog/authors.yaml"])
        .map(|path| table_keys(&path))
        .unwrap_or_default();
    let tags = first_existing(root, &["blog/tags.yml", "blog/tags.yaml"])
        .map(|path| table_keys(&path))
        .unwrap_or_default();
    if authors.is_empty() && tags.is_empty() {
        return;
    }

    let blog = root.join("blog");
    if !blog.is_dir() {
        return;
    }

    for entry in std::fs::read_dir(&blog).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.ends_with(".md") && !name.ends_with(".mdx") {
            continue;
        }
        let path = entry.path();
        let Ok(raw) = std::fs::read_to_string(&path) else {
            continue;
        };
        let front = split(&raw);
        let pairs = fields(&front.inner);
        let relative = rel(root, &path);

        for (key, set, code) in [
            ("authors", &authors, "undefined_author"),
            ("tags", &tags, "undefined_tag"),
        ] {
            let Some(value) = pairs
                .iter()
                .find(|(field, _)| field == key)
                .map(|(_, value)| value)
            else {
                continue;
            };
            for item in list_value(value) {
                if !item.is_empty() && !set.contains(&item) {
                    out.push(SiteIssue {
                        level: "warn",
                        code,
                        path: relative.clone(),
                        detail: item,
                    });
                }
            }
        }
    }
}

/// 一个仓库的站点级问题。识别不出框架时给空表。
pub fn check_site(root: &Path) -> Vec<SiteIssue> {
    let Some(profile) = detect(root) else {
        return Vec::new();
    };

    let mut out = Vec::new();

    if profile.id == "hugo" {
        for content in &profile.roots {
            let dir = root.join(&content.path);
            if dir.is_dir() {
                walk_conflicts(root, &dir, 0, &mut out);
            }
        }
    }

    if profile.id == "docusaurus" {
        check_references(root, &mut out);
    }

    out
}

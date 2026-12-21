//! 站点级检查：单篇文档之外，只有把整个仓库放在一起才看得出来的问题。
//!
//! 与 `check`（单文档）分开：那个回答「这一篇有没有写坏」，这个回答
//! 「这个仓库会不会构建失败 / 链接失效」。两者都只读。
//!
//! 文案不在 Rust 里：`code` 是稳定的点分标识，界面翻 `site.issue.<code>`，
//! `detail` 只放具体的键名或文件名。

mod covers;

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

use std::collections::BTreeSet;
use std::path::Path;

use serde::Serialize;
use talc_md::{fields, list_value, split};
use ts_rs::TS;

use crate::profile::{detect, ConfigRole};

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

/// 目录下的 Markdown，深度受限。
fn markdown_files(dir: &Path, depth: usize, out: &mut Vec<std::path::PathBuf>) {
    if depth > MAX_DEPTH {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let is_dir = entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false);
        if is_dir {
            if !skip(&name) {
                markdown_files(&entry.path(), depth + 1, out);
            }
        } else if name.ends_with(".md") || name.ends_with(".mdx") {
            out.push(entry.path());
        }
    }
}

/// `[taxonomies]` / `taxonomies:` 块里声明的键（右侧那个复数名）。
fn declared_taxonomies(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut inside = false;

    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if !inside {
            inside = trimmed == "[taxonomies]" || trimmed == "taxonomies:";
            continue;
        }
        // 下一个表头 / 下一个顶层键，块结束
        if trimmed.starts_with('[') {
            break;
        }
        if line.len() - line.trim_start().len() == 0 && !trimmed.contains('=') {
            break;
        }

        let value = trimmed
            .split_once('=')
            .or_else(|| trimmed.split_once(':'))
            .map(|(_, value)| {
                value
                    .trim()
                    .trim_matches('"')
                    .trim_matches('\'')
                    .to_string()
            });
        if let Some(value) = value {
            if !value.is_empty() {
                out.push(value);
            }
        }
    }
    out
}

/// 文章用了没声明的分类键。Hugo 会静默忽略，页面上就是「标签不见了」。
fn check_taxonomies(root: &Path, site: &Path, content: &Path, out: &mut Vec<SiteIssue>) {
    let Ok(text) = std::fs::read_to_string(site) else {
        return;
    };
    let mut declared = declared_taxonomies(&text);
    if declared.is_empty() {
        declared = vec!["tags".to_string(), "categories".to_string()];
    }

    let mut files = Vec::new();
    markdown_files(content, 0, &mut files);
    for path in files {
        let Ok(raw) = std::fs::read_to_string(&path) else {
            continue;
        };
        let front = split(&raw);
        let pairs = fields(&front.inner);
        for key in ["tags", "categories", "series"] {
            let used = pairs.iter().any(|(name, _)| name == key);
            let declared_here = declared.iter().any(|item| item == key);
            if used && !declared_here {
                out.push(SiteIssue {
                    level: "warn",
                    code: "taxonomy_undeclared",
                    path: rel(root, &path),
                    detail: key.to_string(),
                });
            }
        }
    }
}

/// `z.object({ ... })` 里声明的字段名。只认 `name: z.` 这种写法。
fn schema_keys(text: &str) -> Vec<String> {
    text.lines()
        .filter_map(|line| {
            let (name, rest) = line.trim().split_once(':')?;
            let name = name.trim();
            if name.is_empty() || name.contains(' ') {
                return None;
            }
            rest.trim().starts_with("z.").then(|| name.to_string())
        })
        .collect()
}

/// Astro 的 schema 之外的键会让构建直接失败，比「样式不对」严重得多。
fn check_schema(root: &Path, schema: &Path, content: &Path, out: &mut Vec<SiteIssue>) {
    let Ok(text) = std::fs::read_to_string(schema) else {
        return;
    };
    let known = schema_keys(&text);
    if known.is_empty() {
        return;
    }

    let mut files = Vec::new();
    markdown_files(content, 0, &mut files);
    for path in files {
        let Ok(raw) = std::fs::read_to_string(&path) else {
            continue;
        };
        let front = split(&raw);
        for (name, _) in fields(&front.inner) {
            if !known.iter().any(|item| item == &name) {
                out.push(SiteIssue {
                    level: "warn",
                    code: "schema_field_unknown",
                    path: rel(root, &path),
                    detail: name,
                });
            }
        }
    }
}

/// 配置里的 `link: "/x"`，只取站内绝对路径。
fn links_in(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for line in text.lines() {
        // 一行里可能有好几个 link（侧栏数组常写在一行）
        for (at, _) in line.match_indices("link:") {
            let rest = line[at + 5..].trim_start();
            let Some(rest) = rest.strip_prefix('"').or_else(|| rest.strip_prefix('\'')) else {
                continue;
            };
            let end = rest.find(['"', '\'']).unwrap_or(rest.len());
            out.push(rest[..end].to_string());
        }
    }
    out
}

/// 侧栏指向不存在的文件：本地看不出来，构建后是 404。
fn check_sidebar(root: &Path, site: &Path, out: &mut Vec<SiteIssue>) {
    let Ok(text) = std::fs::read_to_string(site) else {
        return;
    };
    let base = if rel(root, site).starts_with("docs/") {
        root.join("docs")
    } else {
        root.to_path_buf()
    };

    for link in links_in(&text) {
        if !link.starts_with('/') {
            continue;
        }
        let relative = link.trim_start_matches('/').trim_end_matches('/');
        if relative.is_empty() {
            continue;
        }
        let candidates = [
            format!("{relative}.md"),
            format!("{relative}/index.md"),
            format!("{relative}/README.md"),
        ];
        if !candidates.iter().any(|item| base.join(item).is_file()) {
            out.push(SiteIssue {
                level: "warn",
                code: "sidebar_link_missing",
                path: rel(root, site),
                detail: link,
            });
        }
    }
}

/// 一个仓库的站点级问题。识别不出框架时给空表。
pub fn check_site(root: &Path) -> Vec<SiteIssue> {
    let Some(profile) = detect(root) else {
        return Vec::new();
    };

    let mut out = Vec::new();

    let site = profile
        .configs
        .iter()
        .find(|item| item.role == ConfigRole::Site)
        .map(|item| root.join(&item.path));

    match profile.id {
        "hugo" => {
            for content in &profile.roots {
                let dir = root.join(&content.path);
                if dir.is_dir() {
                    walk_conflicts(root, &dir, 0, &mut out);
                    if let Some(site) = &site {
                        check_taxonomies(root, site, &dir, &mut out);
                    }
                }
            }
        }
        "docusaurus" => check_references(root, &mut out),
        "astro" => {
            let schema = profile
                .configs
                .iter()
                .find(|item| item.role == ConfigRole::Schema)
                .map(|item| root.join(&item.path));
            if let (Some(schema), Some(content)) = (schema, profile.roots.first()) {
                check_schema(root, &schema, &root.join(&content.path), &mut out);
            }
        }
        "vitepress" | "vuepress" => {
            if let Some(site) = &site {
                check_sidebar(root, site, &mut out);
            }
        }
        _ => {}
    }

    covers::check_covers(root, &mut out);
    out
}

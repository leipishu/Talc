//! 目录分节：把「文件夹」变成「有标题、有顺序的目录」。
//!
//! 标题来自各框架自己的描述符——Hugo 的 `_index.md`、Docusaurus 的
//! `_category_.yml`、VitePress/VuePress 的 `index.md`。同一个目录在四个框架里
//! 有四种写法，所以这里只读 `SectionRules`，不认框架名。
//!
//! 资源包不是分节：Hugo 的 leaf bundle（有 `index.md` 无 `_index.md`）与 Hexo 的
//! `post_asset_folder`（同目录有同名 `.md`）都是文章的家，直接跳过。

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

use std::cmp::Ordering;
use std::path::Path;

use serde::Serialize;
use talc_md::{fields, split};
use ts_rs::TS;

use crate::profile::{detect, BundleRule, SectionRules};

const MAX_DEPTH: u32 = 6;

#[derive(Debug, Clone, Serialize, PartialEq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct Section {
    /// 相对仓库根，`/` 分隔。
    pub dir: String,
    pub title: String,
    /// Hugo `weight`、Docusaurus `position`。没有就是 `None`，按标题排。
    pub order: Option<f64>,
    /// 内容根的直接子目录为 0，逐层加一。
    pub depth: u32,
    /// 标题来自哪个文件。目录名兜底时为 `None`。
    pub source: Option<String>,
    /// 直属这一层的文章数（不含子目录）。
    pub articles: u32,
}

fn rel(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

fn is_md(name: &str) -> bool {
    name.ends_with(".md") || name.ends_with(".mdx")
}

fn skip_dir(name: &str) -> bool {
    name.starts_with('.') || name == "node_modules"
}

/// 子项按名称排序，返回 `(名字, 是否目录)`。
fn entries(dir: &Path) -> Vec<(String, bool)> {
    let Ok(list) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut out: Vec<(String, bool)> = list
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_str()?.to_string();
            let is_dir = entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false);
            Some((name, is_dir))
        })
        .collect();
    out.sort_by(|a, b| a.0.cmp(&b.0));
    out
}

/// 读一个标量：Markdown 走 front-matter，YAML / JSON 走逐行的 `key: value`。
///
/// 只认标量。`_category_.yml` 与 `_category_.json` 都是扁平的键值对，
/// 这一层不需要完整解析器——真正的解析留给写回那一期。
fn scalar(path: &Path, key: &str) -> Option<String> {
    let text = std::fs::read_to_string(path).ok()?;

    if path.extension().and_then(|ext| ext.to_str()) == Some("md") {
        let front = split(&text);
        return fields(&front.inner)
            .into_iter()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value);
    }

    for line in text.lines() {
        let trimmed = line.trim().trim_end_matches(',');
        let Some((name, value)) = trimmed.trim_start_matches('"').split_once(':') else {
            continue;
        };
        if name.trim().trim_matches('"') == key {
            return Some(value.trim().trim_matches('"').to_string());
        }
    }
    None
}

fn number(path: &Path, key: &str) -> Option<f64> {
    scalar(path, key)?.trim().parse::<f64>().ok()
}

fn is_bundle(dir: &Path, name: &str, rules: &SectionRules) -> bool {
    match rules.bundle {
        BundleRule::LeafIndex => dir.join("index.md").is_file() && !dir.join("_index.md").is_file(),
        BundleRule::SiblingStem => dir
            .parent()
            .map(|parent| parent.join(format!("{name}.md")).is_file())
            .unwrap_or(false),
        BundleRule::SingleIndex | BundleRule::None => false,
    }
}

/// 直属文章数：不算描述符自己（`_index.md` 是目录的页，不是文章）。
fn count_articles(dir: &Path, rules: &SectionRules) -> u32 {
    entries(dir)
        .into_iter()
        .filter(|(name, is_dir)| !is_dir && is_md(name))
        .filter(|(name, _)| !rules.descriptor_names.contains(name))
        .count() as u32
}

fn describe(root: &Path, dir: &Path, name: &str, rules: &SectionRules, depth: u32) -> Section {
    let candidates = rules
        .descriptor_names
        .iter()
        .chain(rules.index_names.iter());

    let mut source = None;
    let mut title = None;
    let mut order = None;

    for candidate in candidates {
        let path = dir.join(candidate);
        if !path.is_file() {
            continue;
        }
        title = rules
            .title_keys
            .iter()
            .find_map(|key| scalar(&path, key))
            .filter(|value| !value.is_empty());
        order = rules
            .order_key
            .as_deref()
            .and_then(|key| number(&path, key));
        source = Some(rel(root, &path));
        break;
    }

    Section {
        dir: rel(root, dir),
        title: title.unwrap_or_else(|| name.to_string()),
        order,
        depth,
        source,
        articles: count_articles(dir, rules),
    }
}

fn by_order(a: &Section, b: &Section) -> Ordering {
    match (a.order, b.order) {
        (Some(left), Some(right)) => left
            .partial_cmp(&right)
            .unwrap_or(Ordering::Equal)
            .then_with(|| a.title.cmp(&b.title)),
        (Some(_), None) => Ordering::Less,
        (None, Some(_)) => Ordering::Greater,
        (None, None) => a.title.cmp(&b.title),
    }
}

/// 深度优先，同一层按 `order` 再按标题排。返回 `(这个目录有没有内容, 分节表)`。
fn walk(root: &Path, dir: &Path, rules: &SectionRules, depth: u32) -> (bool, Vec<Section>) {
    if depth > MAX_DEPTH {
        return (false, Vec::new());
    }

    let own = entries(dir)
        .iter()
        .any(|(name, is_dir)| !is_dir && is_md(name));

    let mut level: Vec<(Section, Vec<Section>)> = Vec::new();
    for (name, is_dir) in entries(dir) {
        if !is_dir || skip_dir(&name) {
            continue;
        }
        let sub = dir.join(&name);
        if is_bundle(&sub, &name, rules) {
            continue;
        }
        let (inner, children) = walk(root, &sub, rules, depth + 1);
        if !inner {
            continue;
        }
        level.push((describe(root, &sub, &name, rules, depth), children));
    }

    level.sort_by(|a, b| by_order(&a.0, &b.0));

    let mut out = Vec::new();
    for (section, children) in level {
        out.push(section);
        out.extend(children);
    }

    (own || !out.is_empty(), out)
}

/// 所有内容根下的分节，树序（父在子前），同层按 `order`。
pub fn list_sections(root: &Path) -> Vec<Section> {
    let Some(profile) = detect(root) else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for content in &profile.roots {
        let dir = root.join(&content.path);
        if !dir.is_dir() {
            continue;
        }
        let (_, children) = walk(root, &dir, &profile.sections, 0);
        out.extend(children);
    }
    out
}

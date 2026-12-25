//! Article inventory for blog repositories.
//!
//! A blog is a set of articles, not a set of files: the sidebar groups by
//! draft/published state and shows the front-matter title, never the filename.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::SystemTime;

use serde::Serialize;
use talc_md::{fields, list_value, split};
use ts_rs::TS;

use crate::detect;
use crate::profile::RootKind;

mod classify;

pub(crate) use classify::{inner_of, root_of, Classifier, DocFacts};

const MAX_DEPTH: usize = 6;
const MAX_ARTICLES: usize = 2_000;
const MAX_BYTES: u64 = 512 * 1024;

/// 仓库里的 Markdown 不都是"文章"。分类靠命名、位置、front-matter 与正文形态打分。
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum ArticleKind {
    Post,
    Page,
    Meta,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct Article {
    /// Path relative to the repository root, with `/` separators.
    pub path: String,
    pub title: String,
    pub date: String,
    pub draft: bool,
    pub tags: Vec<String>,
    pub kind: ArticleKind,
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

/// 文件指纹：mtime + 长度。两者都没变就不必重读、重解析。
#[derive(Clone, Copy, PartialEq, Eq)]
struct Fingerprint {
    mtime: u128,
    size: u64,
}

struct Cached {
    stamp: Fingerprint,
    /// 画像与排除规则的作用域；变了就不能复用旧分类
    scope: String,
    article: Option<Article>,
}

/// 文章清单的缓存。清单跟着每一次落盘（fsRev）刷新，但一篇博客里
/// 绝大多数文件并没有变——每次刷新都重读重解析整站是纯浪费。
/// 这里按路径存一份"指纹 → 解析结果"，刷新时只 stat，不读文件。
fn cache() -> &'static Mutex<HashMap<PathBuf, Cached>> {
    static CACHE: OnceLock<Mutex<HashMap<PathBuf, Cached>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn fingerprint(meta: &std::fs::Metadata) -> Fingerprint {
    let mtime = meta
        .modified()
        .ok()
        .and_then(|time| time.duration_since(SystemTime::UNIX_EPOCH).ok())
        .map(|delta| delta.as_nanos())
        .unwrap_or(0);
    Fingerprint {
        mtime,
        size: meta.len(),
    }
}

/// 指纹由调用方带进来：`DirEntry::metadata()` 在 Windows 上直接复用目录枚举
/// 的结果，而 `path.metadata()` 会为每个文件再开一次句柄。600 篇就是 600 次
/// 多余的系统调用。
fn read_article(
    root: &Path,
    path: &Path,
    seen: &mut HashSet<PathBuf>,
    stamp: Fingerprint,
    classifier: &Classifier,
    scope: Option<(&str, RootKind)>,
) -> Option<Article> {
    seen.insert(path.to_path_buf());

    if let Ok(guard) = cache().lock() {
        if let Some(hit) = guard.get(path) {
            if hit.stamp == stamp && hit.scope == classifier.scope() {
                return hit.article.clone();
            }
        }
    }

    let article = parse_article(root, path, stamp.size, classifier, scope);
    if let Ok(mut guard) = cache().lock() {
        guard.insert(
            path.to_path_buf(),
            Cached {
                stamp,
                scope: classifier.scope().to_string(),
                article: article.clone(),
            },
        );
    }
    article
}

fn parse_article(
    root: &Path,
    path: &Path,
    size: u64,
    classifier: &Classifier,
    scope: Option<(&str, RootKind)>,
) -> Option<Article> {
    if size > MAX_BYTES {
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

    let date = find("date").unwrap_or_default();
    let tags = find("tags")
        .map(|value| list_value(&value))
        .unwrap_or_default();
    let stem = path
        .file_stem()
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_default();
    let (root_path, root_kind) = match scope {
        Some((base, kind)) => (Some(base), Some(kind)),
        None => (None, None),
    };
    let inner = root_path
        .map(|base| inner_of(base, &relative))
        .unwrap_or(&relative);
    let kind = classifier.classify(&DocFacts {
        path: &relative,
        inner,
        root_kind,
        root_path,
        stem: &stem,
        has_front: !front.inner.trim().is_empty(),
        has_date: !date.is_empty(),
        has_tags: !tags.is_empty(),
    });

    Some(Article {
        path: relative,
        title,
        date,
        draft: find("draft").map(|value| value == "true").unwrap_or(false),
        tags,
        kind,
    })
}

struct WalkCtx<'a, 'p> {
    root: &'a Path,
    classifier: &'a Classifier<'p>,
    skip: &'a [String],
    scope: (&'a str, RootKind),
}

fn walk(
    ctx: &WalkCtx<'_, '_>,
    dir: &Path,
    depth: usize,
    out: &mut Vec<Article>,
    seen: &mut HashSet<PathBuf>,
) {
    if depth > MAX_DEPTH || out.len() >= MAX_ARTICLES {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };

    let mut children: Vec<(String, PathBuf, bool, Option<Fingerprint>)> = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let is_dir = entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false);
        let stamp = if is_dir {
            None
        } else {
            entry.metadata().ok().map(|meta| fingerprint(&meta))
        };
        children.push((name, entry.path(), is_dir, stamp));
    }
    children.sort_by(|a, b| a.0.cmp(&b.0));

    for (name, path, is_dir, stamp) in children {
        if is_dir {
            if name.starts_with('.') || name == "node_modules" {
                continue;
            }
            walk(ctx, &path, depth + 1, out, seen);
            continue;
        }
        if ctx.skip.iter().any(|item| item == &name) {
            continue;
        }
        if name.ends_with(".md") || name.ends_with(".mdx") {
            if let Some(stamp) = stamp {
                if let Some(article) = read_article(
                    ctx.root,
                    &path,
                    seen,
                    stamp,
                    ctx.classifier,
                    Some(ctx.scope),
                ) {
                    out.push(article);
                }
            }
        }
    }
}

/// Every markdown file under the detected content roots, newest first.
pub fn list_articles(root: &Path) -> Vec<Article> {
    let profile = detect(root);
    let classifier = Classifier::new(root, profile.as_ref());
    let roots: Vec<(String, RootKind)> = profile
        .as_ref()
        .map(|item| {
            item.roots
                .iter()
                .map(|root| (root.path.clone(), root.kind))
                .collect::<Vec<(String, RootKind)>>()
        })
        .unwrap_or_else(|| vec![(".".to_string(), RootKind::Mixed)]);

    // 目录描述符不是文章：Hugo 的 `_index.md` 渲染的是分节列表页，本身没有正文。
    // 只跳过 `_` 开头的，避免把 VitePress / VuePress 的 `index.md` 一起吃掉。
    let skip: Vec<String> = profile
        .as_ref()
        .map(|item| {
            item.sections
                .descriptor_names
                .iter()
                .filter(|name| name.starts_with('_'))
                .cloned()
                .collect()
        })
        .unwrap_or_default();

    let mut out = Vec::new();
    let mut seen: HashSet<PathBuf> = HashSet::new();
    for (entry, kind) in roots {
        let dir = root.join(&entry);
        if dir.is_dir() {
            let ctx = WalkCtx {
                root,
                classifier: &classifier,
                skip: &skip,
                scope: (&entry, kind),
            };
            walk(&ctx, &dir, 0, &mut out, &mut seen);
        }
    }

    // 仓库根目录的 Markdown（README / CONTRIBUTING / AGENTS…）也要收进来，
    // 它们不在任何内容根里，统一归到项目文件，界面上默认折叠。
    if let Ok(entries) = std::fs::read_dir(root) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let is_file = entry
                .file_type()
                .map(|kind| kind.is_file())
                .unwrap_or(false);
            if !is_file || !(name.ends_with(".md") || name.ends_with(".mdx")) {
                continue;
            }
            if out.iter().any(|article| article.path == name) {
                continue;
            }
            let Some(stamp) = entry.metadata().ok().map(|meta| fingerprint(&meta)) else {
                continue;
            };
            if let Some(article) =
                read_article(root, &entry.path(), &mut seen, stamp, &classifier, None)
            {
                out.push(article);
            }
        }
    }

    // 这次扫描没见到的文件（改名、删除、移出内容根）从缓存里清掉，内存不会越攒越多
    if let Ok(mut guard) = cache().lock() {
        guard.retain(|path, _| seen.contains(path));
    }

    out.sort_by(|a, b| {
        (a.kind as u8)
            .cmp(&(b.kind as u8))
            .then_with(|| b.date.cmp(&a.date))
            .then_with(|| a.title.cmp(&b.title))
    });
    out
}

#[cfg(test)]
mod tests;

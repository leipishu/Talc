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

use crate::detect;

const MAX_DEPTH: usize = 6;
const MAX_ARTICLES: usize = 2_000;
const MAX_BYTES: u64 = 512 * 1024;

/// 仓库里的 Markdown 不都是"文章"。分类靠命名、位置、front-matter 与正文形态打分。
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ArticleKind {
    Post,
    Page,
    Meta,
}

#[derive(Debug, Clone, Serialize)]
pub struct Article {
    /// Path relative to the repository root, with `/` separators.
    pub path: String,
    pub title: String,
    pub date: String,
    pub draft: bool,
    pub tags: Vec<String>,
    pub kind: ArticleKind,
}

/// 仓库级文档：默认折叠，不混进文章列表。
const META_STEMS: [&str; 10] = [
    "readme",
    "contributing",
    "agents",
    "code_of_conduct",
    "license",
    "changelog",
    "security",
    "support",
    "notice",
    "authors",
];

/// 固定页面：是站点的一部分，但不是时间线文章。
const PAGE_STEMS: [&str; 12] = [
    "about",
    "contact",
    "links",
    "friends",
    "guestbook",
    "now",
    "uses",
    "resume",
    "notes",
    "moments",
    "timeline",
    "album",
];

/// 这些目录装的是页面或短动态，不是仓库说明。
const PAGE_DIRS: [&str; 5] = ["/notes/", "/moments/", "/pages/", "/gallery/", "/album/"];

const POST_DIRS: [&str; 4] = ["/posts/", "/_posts/", "/blog/", "/articles/"];

fn classify(
    relative: &str,
    stem: &str,
    has_front: bool,
    has_date: bool,
    has_tags: bool,
    body_len: usize,
) -> ArticleKind {
    let lower_stem = stem.to_ascii_lowercase();
    let lower_path = relative.to_ascii_lowercase();
    let mut post = 0i32;
    let mut page = 0i32;
    let mut meta = 0i32;

    if META_STEMS.contains(&lower_stem.as_str()) {
        meta += 12;
    }
    if PAGE_STEMS.contains(&lower_stem.as_str()) {
        page += 8;
    }
    if PAGE_DIRS.iter().any(|dir| lower_path.contains(dir)) {
        page += 6;
    }
    if POST_DIRS.iter().any(|dir| lower_path.contains(dir)) {
        post += 7;
    }
    // content/about.md 这种"内容根下一层"的，通常是页面
    if lower_path.matches('/').count() == 1 {
        page += 3;
    }
    if has_date {
        post += 4;
    }
    if has_tags {
        post += 2;
    }
    if !has_front {
        meta += 3;
    }
    if body_len < 240 {
        meta += 2;
    }
    if lower_stem.starts_with('_') {
        meta += 2;
    }

    if meta >= post && meta >= page {
        ArticleKind::Meta
    } else if page >= post {
        ArticleKind::Page
    } else {
        ArticleKind::Post
    }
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
) -> Option<Article> {
    seen.insert(path.to_path_buf());

    if let Ok(guard) = cache().lock() {
        if let Some(hit) = guard.get(path) {
            if hit.stamp == stamp {
                return hit.article.clone();
            }
        }
    }

    let article = parse_article(root, path, stamp.size);
    if let Ok(mut guard) = cache().lock() {
        guard.insert(
            path.to_path_buf(),
            Cached {
                stamp,
                article: article.clone(),
            },
        );
    }
    article
}

fn parse_article(root: &Path, path: &Path, size: u64) -> Option<Article> {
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
    let kind = classify(
        &relative,
        &stem,
        !front.inner.trim().is_empty(),
        !date.is_empty(),
        !tags.is_empty(),
        front.body.trim().len(),
    );

    Some(Article {
        path: relative,
        title,
        date,
        draft: find("draft").map(|value| value == "true").unwrap_or(false),
        tags,
        kind,
    })
}

fn walk(
    root: &Path,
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
            walk(root, &path, depth + 1, out, seen);
            continue;
        }
        if name.ends_with(".md") || name.ends_with(".mdx") {
            if let Some(stamp) = stamp {
                if let Some(article) = read_article(root, &path, seen, stamp) {
                    out.push(article);
                }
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
    let mut seen: HashSet<PathBuf> = HashSet::new();
    for entry in roots {
        let dir = root.join(&entry);
        if dir.is_dir() {
            walk(root, &dir, 0, &mut out, &mut seen);
        }
    }

    // 仓库根目录的 Markdown（README / CONTRIBUTING / AGENTS…）也要收进来，
    // 它们会被打分归到 Meta，界面上默认折叠。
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
            if out.iter().any(|article| article.path.ends_with(&name)) {
                continue;
            }
            let Some(stamp) = entry.metadata().ok().map(|meta| fingerprint(&meta)) else {
                continue;
            };
            if let Some(article) = read_article(root, &entry.path(), &mut seen, stamp) {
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
    fn separates_repo_docs_and_pages_from_posts() {
        let dir = sandbox("kinds");
        fs::write(dir.join("README.md"), "# 仓库说明\n\n用法见下。\n").unwrap();
        fs::write(
            dir.join("source/_posts/about.md"),
            "---\ntitle: 关于\n---\n\n我是谁。\n",
        )
        .unwrap();
        fs::write(
            dir.join("source/_posts/hello.md"),
            "---\ntitle: 你好\ndate: 2026-01-01\ntags: [a]\n---\n\n正文很长很长。\n",
        )
        .unwrap();

        let list = list_articles(&dir);
        let kinds: Vec<(&str, ArticleKind)> =
            list.iter().map(|a| (a.title.as_str(), a.kind)).collect();
        assert!(kinds
            .iter()
            .any(|(t, k)| *t == "你好" && *k == ArticleKind::Post));
        assert!(kinds.iter().any(|(_, k)| *k == ArticleKind::Meta));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn notes_directory_is_a_page_not_repo_file() {
        let dir = std::env::temp_dir().join(format!("talc-notes-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("content/notes")).unwrap();
        fs::write(dir.join("hugo.toml"), "").unwrap();
        fs::write(
            dir.join("content/notes/moment.md"),
            "---\ntitle: 一条动态\n---\n\n今天修好了表格。\n",
        )
        .unwrap();

        let list = list_articles(&dir);
        let found = list.iter().find(|a| a.title == "一条动态").unwrap();
        assert_eq!(found.kind, ArticleKind::Page);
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

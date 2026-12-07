//! 博客搜索：标题、正文、标签，以及 front-matter 里的任意字段。
//!
//! 与笔记模式不同，博客仓库没有常驻索引。文章量在几百篇，一次查询现读文件
//! 是毫秒级，换来的是"改完立刻搜得到"，也不必再养一套失效判断。
//!
//! 查询语法刻意做小：裸词搜标题 / 正文 / 标签 / 路径，`key:value` 过滤
//! front-matter，词前加 `-` 取反，空格分隔即"且"。这样 `date:2026 draft:true`
//! 这类博客特有的查询不用另开一套筛选控件。

use std::path::Path;

use serde::Serialize;
use talc_md::{fields, split};

use crate::articles::{list_articles, Article, ArticleKind};

/// 片段只留一行、最多这么多字符：侧栏宽 268px，再多也看不全。
const SNIPPET_CHARS: usize = 160;
/// 单次查询返回上限。超出部分靠收窄查询解决，不靠翻页。
const MAX_HITS: usize = 500;

#[derive(Debug, Clone, Serialize)]
pub struct ArticleHit {
    /// 相对仓库根，`/` 分隔。
    pub path: String,
    pub title: String,
    pub date: String,
    pub tags: Vec<String>,
    pub draft: bool,
    pub kind: ArticleKind,
    /// 命中行（从 1 起）；命中标题、标签或 front-matter 时为 0。
    pub line: usize,
    /// 一行片段：正文命中的那一行，或 `key: value` / `#tag` / 标题。
    pub snippet: String,
    /// 命中的 front-matter 键；正文与标题命中为 None。
    pub field: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ArticleSearch {
    pub hits: Vec<ArticleHit>,
    /// 匹配到的篇数，可能大于 `hits.len()`（被 limit 截断时）。
    pub total: usize,
    /// 这次查询扫过多少篇：让人知道"库有多大、搜得多全"。
    pub scanned: usize,
    pub truncated: bool,
}

/// 一个查询词。`key` 为空表示裸词。
struct Term {
    negated: bool,
    key: Option<String>,
    value: String,
}

/// 一篇待匹配的文章：元数据来自文章清单，正文与字段现读。
struct Doc {
    article: Article,
    body: String,
    /// 预小写的正文：每次查询都要按词扫，逐个 `to_lowercase` 太浪费。
    body_lower: String,
    /// front-matter 的键值对，键已小写。
    pairs: Vec<(String, String)>,
    /// 正文第一行在整篇文档里的行号（0 起），用来把片段行号换算回去。
    body_offset: usize,
}

fn parse(input: &str) -> Vec<Term> {
    input
        .split_whitespace()
        .filter_map(|raw| {
            let (negated, rest) = match raw.strip_prefix('-') {
                Some(rest) if !rest.is_empty() => (true, rest),
                _ => (false, raw),
            };
            // 冒号左边必须以字母或下划线开头：`12:30`、`http://x` 都当普通词，
            // 否则用户搜时间会莫名其妙地"没有结果"。
            let (key, value) = match rest.split_once(':') {
                Some((key, value))
                    if !value.is_empty()
                        && key
                            .chars()
                            .next()
                            .is_some_and(|first| first.is_alphabetic() || first == '_') =>
                {
                    (Some(key.to_lowercase()), value.to_lowercase())
                }
                _ => (None, rest.to_lowercase()),
            };
            if value.is_empty() {
                return None;
            }
            Some(Term {
                negated,
                key,
                value,
            })
        })
        .collect()
}

fn contains(haystack: &str, needle: &str) -> bool {
    haystack.to_lowercase().contains(needle)
}

fn clip(text: &str) -> String {
    let mut out = String::with_capacity(SNIPPET_CHARS.min(text.len()));
    for (index, ch) in text.chars().enumerate() {
        if index >= SNIPPET_CHARS {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

fn kind_str(kind: ArticleKind) -> &'static str {
    match kind {
        ArticleKind::Post => "post",
        ArticleKind::Page => "page",
        ArticleKind::Meta => "meta",
    }
}

impl Doc {
    fn load(root: &Path, article: Article) -> Option<Doc> {
        let raw = std::fs::read_to_string(root.join(&article.path)).ok()?;
        let front = split(&raw);
        let end = front.end.min(raw.len());
        let body_offset = raw[..end].matches('\n').count();
        let pairs = fields(&front.inner)
            .into_iter()
            .map(|(key, value)| (key.to_lowercase(), value))
            .collect();
        let body_lower = front.body.to_lowercase();
        Some(Doc {
            article,
            body: front.body,
            body_lower,
            pairs,
            body_offset,
        })
    }

    /// 正文里第一处命中：返回（0 起行号，原行）。
    fn find_line(&self, needle: &str) -> Option<(usize, &str)> {
        self.body
            .lines()
            .enumerate()
            .find(|(_, line)| line.to_lowercase().contains(needle))
    }

    /// 某个字段是否命中。`tags` / `title` / `path` / `kind` 是文章元数据而不是
    /// front-matter，但用户不该记这些区别，统一当字段用。
    fn field_matches(&self, key: &str, needle: &str) -> bool {
        match key {
            "tag" | "tags" => self.article.tags.iter().any(|tag| contains(tag, needle)),
            "title" => contains(&self.article.title, needle),
            "path" | "file" => contains(&self.article.path, needle),
            "kind" => kind_str(self.article.kind) == needle,
            _ => self
                .pairs
                .iter()
                .any(|(name, value)| name == key && contains(value, needle)),
        }
    }

    fn bare_matches(&self, needle: &str) -> bool {
        self.body_lower.contains(needle)
            || contains(&self.article.title, needle)
            || contains(&self.article.path, needle)
            || self.article.tags.iter().any(|tag| contains(tag, needle))
            || self.pairs.iter().any(|(_, value)| contains(value, needle))
    }

    /// 这个词的命中位置。优先正文（能跳到行），其次标题，最后字段与标签。
    fn probe(&self, term: &Term) -> Option<(usize, String, Option<String>)> {
        let Some(key) = term.key.as_deref() else {
            if let Some((index, line)) = self.find_line(&term.value) {
                return Some((self.body_offset + index + 1, clip(line.trim()), None));
            }
            if contains(&self.article.title, &term.value) {
                return Some((0, clip(&self.article.title), None));
            }
            if let Some(tag) = self
                .article
                .tags
                .iter()
                .find(|tag| contains(tag, &term.value))
            {
                return Some((0, format!("#{tag}"), Some("tags".to_string())));
            }
            if let Some((name, value)) = self
                .pairs
                .iter()
                .find(|(_, value)| contains(value, &term.value))
            {
                return Some((0, clip(&format!("{name}: {value}")), Some(name.clone())));
            }
            if contains(&self.article.path, &term.value) {
                return Some((0, clip(&self.article.path), Some("path".to_string())));
            }
            return None;
        };

        if !self.field_matches(key, &term.value) {
            return None;
        }
        let text = match self.pairs.iter().find(|(name, _)| name == key) {
            Some((_, value)) => format!("{key}: {}", clip(value)),
            None if key == "title" => clip(&self.article.title),
            None if key == "kind" => format!("kind: {}", kind_str(self.article.kind)),
            None if key == "tag" || key == "tags" => self.article.tags.join(", "),
            None if key == "path" || key == "file" => self.article.path.clone(),
            None => clip(&self.article.title),
        };
        Some((0, text, Some(key.to_string())))
    }
}

fn matches(doc: &Doc, term: &Term) -> bool {
    let hit = match &term.key {
        Some(key) => doc.field_matches(key, &term.value),
        None => doc.bare_matches(&term.value),
    };
    hit != term.negated
}

/// 排序权重：front-matter / 标题命中在前，只有正文命中的排后面。
fn rank(hit: &ArticleHit) -> u8 {
    if hit.line > 0 {
        1
    } else if hit.field.is_none() {
        2
    } else {
        3
    }
}

/// 按查询语法搜文章。`input` 为空时返回空结果，不当作"匹配全部"。
pub fn search_articles(root: &Path, input: &str, limit: usize) -> ArticleSearch {
    let terms = parse(input);
    let articles = list_articles(root);
    let scanned = articles.len();
    let limit = limit.clamp(1, MAX_HITS);

    if terms.is_empty() {
        return ArticleSearch {
            hits: Vec::new(),
            total: 0,
            scanned,
            truncated: false,
        };
    }

    let mut found: Vec<(u8, ArticleHit)> = Vec::new();
    for article in articles {
        let Some(doc) = Doc::load(root, article) else {
            continue;
        };
        if !terms.iter().all(|term| matches(&doc, term)) {
            continue;
        }
        let described = terms
            .iter()
            .filter(|term| !term.negated)
            .find_map(|term| doc.probe(term));
        let (line, snippet, field) = match described {
            Some(found) => found,
            // 全是排除词（`-draft:true` 这种）：命中本身就是"满足条件"，
            // 没有可指的行，用标题占位。
            None if terms.iter().all(|term| term.negated) => (0, clip(&doc.article.title), None),
            // 有正向词却描述不出位置：与 matches 的口径不一致，保守跳过
            None => continue,
        };
        let hit = ArticleHit {
            path: doc.article.path,
            title: doc.article.title,
            date: doc.article.date,
            tags: doc.article.tags,
            draft: doc.article.draft,
            kind: doc.article.kind,
            line,
            snippet,
            field,
        };
        let weight = rank(&hit);
        found.push((weight, hit));
    }

    let total = found.len();
    // 同权重按日期新到旧；没有日期的排在后面。日期是 ISO 串，字典序即时间序。
    found.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then_with(|| b.1.date.cmp(&a.1.date))
            .then_with(|| a.1.path.cmp(&b.1.path))
    });
    let truncated = total > limit;
    found.truncate(limit);

    ArticleSearch {
        hits: found.into_iter().map(|(_, hit)| hit).collect(),
        total,
        scanned,
        truncated,
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::fs;

    fn sandbox(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-search-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write(dir: &Path, name: &str, text: &str) {
        let path = dir.join(name);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(path, text).unwrap();
    }

    const RUST: &str = "---\ntitle: 用 Rust 写博客\ndate: 2026-03-01\ntags: [rust, web]\n---\n\n\
正文第一行。\n这里提到了 Tauri 与前端。\n";

    const OLD: &str = "---\ntitle: 旧文\ndate: 2024-08-09\ndraft: true\n---\n\n\
Rust 也是这篇的主题。\n";

    fn repo(tag: &str) -> std::path::PathBuf {
        let dir = sandbox(tag);
        write(&dir, "content/posts/rust.md", RUST);
        write(&dir, "content/posts/old.md", OLD);
        write(
            &dir,
            "content/about.md",
            "---\ntitle: 关于\n---\n\n联系方式。\n",
        );
        dir
    }

    #[test]
    fn searches_title_body_and_tags() {
        let dir = repo("body");
        // 标题
        let hit = search_articles(&dir, "博客", 20);
        assert_eq!(hit.hits[0].path, "content/posts/rust.md");
        assert_eq!(hit.hits[0].line, 0);
        // 正文：要带行号，行号是整篇文档里的行号（front-matter 占 5 行）
        let hit = search_articles(&dir, "Tauri", 20);
        assert_eq!(hit.hits.len(), 1);
        assert_eq!(hit.hits[0].line, 8);
        assert!(hit.hits[0].snippet.contains("Tauri"));
        // 标签
        let hit = search_articles(&dir, "web", 20);
        assert_eq!(hit.hits.len(), 1);
        assert_eq!(hit.hits[0].field.as_deref(), Some("tags"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn filters_front_matter_fields() {
        let dir = repo("fields");
        let hit = search_articles(&dir, "date:2026", 20);
        assert_eq!(hit.hits.len(), 1);
        assert_eq!(hit.hits[0].title, "用 Rust 写博客");

        let hit = search_articles(&dir, "draft:true", 20);
        assert_eq!(hit.hits.len(), 1);
        assert_eq!(hit.hits[0].title, "旧文");

        let hit = search_articles(&dir, "kind:page", 20);
        assert_eq!(hit.hits.len(), 1);
        assert_eq!(hit.hits[0].path, "content/about.md");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn combines_terms_and_negation() {
        let dir = repo("terms");
        // 两篇正文都有 Rust，只有一篇是 2026 年的
        let hit = search_articles(&dir, "rust date:2026", 20);
        assert_eq!(hit.total, 1);
        assert_eq!(hit.hits[0].title, "用 Rust 写博客");
        // 排除草稿
        let hit = search_articles(&dir, "rust -draft:true", 20);
        assert_eq!(hit.total, 1);
        // 只有排除词：命中的是"满足条件"的全部，没有可指的行就用标题占位
        let hit = search_articles(&dir, "-draft:true", 20);
        assert_eq!(hit.total, 2);
        assert!(hit
            .hits
            .iter()
            .all(|hit| hit.line == 0 && !hit.snippet.is_empty()));
        // 空查询不返回全部
        assert_eq!(search_articles(&dir, "   ", 20).total, 0);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reports_total_scanned_and_truncation() {
        let dir = repo("limit");
        let hit = search_articles(&dir, "rust", 1);
        assert_eq!(hit.total, 2);
        assert_eq!(hit.hits.len(), 1);
        assert!(hit.truncated);
        assert_eq!(hit.scanned, 3);
        let _ = fs::remove_dir_all(&dir);
    }
}

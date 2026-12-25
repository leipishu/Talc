//! 文章分类：把仓库里的 Markdown 分成文章、页面与项目文件。
//!
//! 分类不再只看文件名打分，而是先看「它站在哪」：
//!
//! 1. 仓库级说明文档（README / CONTRIBUTING / AGENTS…）与内容根之外的文件是项目文件；
//! 2. VitePress 的 `srcExclude` 明确排除的路径是项目文件（如 `docs/**`）；
//! 3. 内容根的类型决定大方向：文档根（VitePress / VuePress / Docusaurus docs）
//!    与页面根（Astro `src/pages`）里的 Markdown 都是页面；
//! 4. 只有可能混放文章的内容根（Hugo `content`、Astro `src/content`、自定义站点）
//!    才按目录语义与 front-matter 区分文章和页面：`posts/` 一类目录优先判为文章，
//!    `about` 一类固定页面名与无日期无标签的文档判为页面。

use std::path::Path;

use super::ArticleKind;
use crate::profile::{ConfigRole, RootKind, SiteProfile};

/// 仓库级说明文档：出现在仓库根或内容根之外时归入项目文件。
const REPO_DOCS: &[&str] = &[
    "contributing",
    "agents",
    "code_of_conduct",
    "license",
    "licence",
    "security",
    "support",
    "notice",
    "authors",
    "codeowners",
];

/// 固定页面：是站点的一部分，但不是时间线文章。
const PAGE_STEMS: &[&str] = &[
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
    "privacy",
    "terms",
];

/// 这些目录装的是页面或文档，不是文章。比较的是内容根内的第一段目录名。
const PAGE_DIRS: &[&str] = &[
    "notes", "moments", "pages", "gallery", "album", "docs", "doc", "guide", "guides",
];

/// 文章目录：目录语义优先于文件名。比较的是内容根内的第一段目录名。
const POST_DIRS: &[&str] = &[
    "posts", "post", "blog", "articles", "article", "_posts", "_drafts", "news",
];

/// 分类所需的单篇事实。路径均为 `/` 分隔、仓库根相对。
pub(crate) struct DocFacts<'a> {
    /// 仓库根相对路径。
    pub path: &'a str,
    /// 相对所在内容根的路径；没有内容根时同 `path`。
    pub inner: &'a str,
    /// 内容根类型；`None` 表示文件不在任何内容根里。
    pub root_kind: Option<RootKind>,
    /// 内容根相对仓库的路径，如 `.`、`content`、`docs`。
    pub root_path: Option<&'a str>,
    /// 文件名去掉扩展名后的部分（保留大小写）。
    pub stem: &'a str,
    /// 是否有非空 front-matter。
    pub has_front: bool,
    /// front-matter 里是否有 `date`。
    pub has_date: bool,
    /// front-matter 里是否有 `tags`。
    pub has_tags: bool,
}

/// 一次扫描共用的分类上下文：站点画像与框架配置里的排除规则。
pub(crate) struct Classifier<'a> {
    profile: Option<&'a SiteProfile>,
    excludes: Vec<String>,
    scope: String,
}

impl<'a> Classifier<'a> {
    pub(crate) fn new(root: &Path, profile: Option<&'a SiteProfile>) -> Self {
        let excludes = profile
            .map(|item| config_excludes(root, item))
            .unwrap_or_default();
        let scope = format!(
            "{}|{}|{}",
            profile.map(|item| item.id).unwrap_or("none"),
            profile
                .map(|item| {
                    item.roots
                        .iter()
                        .map(|root| format!("{}:{:?}", root.path, root.kind))
                        .collect::<Vec<_>>()
                        .join(",")
                })
                .unwrap_or_default(),
            excludes.join(",")
        );
        Self {
            profile,
            excludes,
            scope,
        }
    }

    /// 缓存作用域：画像或排除规则变化时旧缓存必须失效。
    pub(crate) fn scope(&self) -> &str {
        &self.scope
    }

    pub(crate) fn classify(&self, facts: &DocFacts<'_>) -> ArticleKind {
        if self.is_repo_doc(facts) {
            return ArticleKind::Meta;
        }
        if self.is_excluded(facts.inner) {
            return ArticleKind::Meta;
        }
        let Some(kind) = facts.root_kind else {
            return ArticleKind::Meta;
        };
        match kind {
            RootKind::Docs | RootKind::Pages => ArticleKind::Page,
            RootKind::Blog if self.is_dedicated_blog(facts) => ArticleKind::Post,
            RootKind::Blog | RootKind::Mixed => classify_by_layout(facts),
        }
    }

    fn is_repo_doc(&self, facts: &DocFacts<'_>) -> bool {
        let file = facts.path.rsplit('/').next().unwrap_or(facts.path);
        let lower = facts.stem.to_ascii_lowercase();
        // VuePress 的 README.md 是目录索引页，不是仓库说明
        if self.is_index_page(facts, file) {
            return false;
        }
        // README 出现在哪一层都是仓库说明（除了上面的索引页例外）
        if lower == "readme" {
            return true;
        }
        let repo_level = !facts.path.contains('/') || facts.root_kind.is_none();
        if !repo_level {
            return false;
        }
        if lower == "changelog" {
            // 小写且带 front-matter 的 changelog.md 是站点页面（如官网的更新日志页）；
            // 仓库根没有 front-matter 或全大写的 CHANGELOG.md 才是项目文件。
            return !facts.has_front || facts.stem == "CHANGELOG";
        }
        REPO_DOCS.contains(&lower.as_str())
    }

    fn is_index_page(&self, facts: &DocFacts<'_>, file: &str) -> bool {
        let Some(profile) = self.profile else {
            return false;
        };
        facts.root_kind == Some(RootKind::Docs)
            && profile
                .sections
                .index_names
                .iter()
                .any(|name| name.eq_ignore_ascii_case(file))
    }

    fn is_excluded(&self, inner: &str) -> bool {
        self.excludes
            .iter()
            .any(|pattern| glob_match(pattern, inner))
    }

    /// Hexo 的 `_posts` / `_drafts` 与 Docusaurus 的 `blog/` 整棵根都是文章。
    fn is_dedicated_blog(&self, facts: &DocFacts<'_>) -> bool {
        match self.profile.map(|item| item.id) {
            Some("hexo") => true,
            Some("docusaurus") => facts.root_path == Some("blog"),
            _ => false,
        }
    }
}

/// 混放文章与页面的内容根：先看目录语义，再看固定页面名，最后看文章信号。
fn classify_by_layout(facts: &DocFacts<'_>) -> ArticleKind {
    let mut segments = facts.inner.split('/').filter(|part| !part.is_empty());
    let first = segments.next().unwrap_or("");
    let nested = facts.inner.contains('/');
    if nested {
        let lower_dir = first.to_ascii_lowercase();
        if POST_DIRS.contains(&lower_dir.as_str()) {
            return ArticleKind::Post;
        }
        if PAGE_DIRS.contains(&lower_dir.as_str()) {
            return ArticleKind::Page;
        }
    }
    let lower_stem = facts.stem.to_ascii_lowercase();
    if PAGE_STEMS.contains(&lower_stem.as_str()) {
        return ArticleKind::Page;
    }
    if facts.has_date || facts.has_tags {
        ArticleKind::Post
    } else {
        ArticleKind::Page
    }
}

/// 相对路径命中的内容根：最长前缀优先。返回 `(根, 根内路径)`。
pub(crate) fn root_of<'p, 'r>(
    profile: &'p SiteProfile,
    relative: &'r str,
) -> Option<(&'p crate::profile::ContentRoot, &'r str)> {
    profile
        .roots
        .iter()
        .filter_map(|root| {
            if root.path == "." {
                Some((root, relative))
            } else if relative == root.path {
                Some((root, ""))
            } else {
                relative
                    .strip_prefix(&format!("{}/", root.path))
                    .map(|inner| (root, inner))
            }
        })
        .max_by_key(|(root, _)| root.path.len())
}

/// 内容根内的相对路径：`content/posts/a.md` 相对 `content` → `posts/a.md`。
pub(crate) fn inner_of<'r>(root_path: &str, relative: &'r str) -> &'r str {
    if root_path == "." {
        relative
    } else {
        relative
            .strip_prefix(root_path)
            .map(|rest| rest.trim_start_matches('/'))
            .unwrap_or(relative)
    }
}

/// VitePress 的 `srcExclude`：只认配置里的字符串数组字面量，不执行 JS/TS。
fn config_excludes(root: &Path, profile: &SiteProfile) -> Vec<String> {
    if profile.id != "vitepress" {
        return Vec::new();
    }
    let Some(file) = profile
        .configs
        .iter()
        .find(|item| item.role == ConfigRole::Site)
    else {
        return Vec::new();
    };
    let Ok(text) = std::fs::read_to_string(root.join(&file.path)) else {
        return Vec::new();
    };
    string_array(&text, "srcExclude")
}

fn string_array(text: &str, key: &str) -> Vec<String> {
    let Some(start) = text.find(key) else {
        return Vec::new();
    };
    // 注释掉的配置不算
    let line = text[..start].rsplit('\n').next().unwrap_or("");
    if line.trim_start().starts_with("//") {
        return Vec::new();
    }
    let rest = &text[start + key.len()..];
    let Some(open) = rest.find('[') else {
        return Vec::new();
    };
    // 键与数组之间只允许空白与 `:` / `=`，避免把后面的无关数组读进来
    if !rest[..open]
        .chars()
        .all(|ch| ch.is_whitespace() || ch == ':' || ch == '=')
    {
        return Vec::new();
    }
    let mut out = Vec::new();
    let mut quote: Option<char> = None;
    let mut current = String::new();
    let mut chars = rest[open + 1..].chars();
    while let Some(ch) = chars.next() {
        match quote {
            Some(mark) => {
                if ch == mark {
                    out.push(std::mem::take(&mut current));
                    quote = None;
                } else if ch == '\\' {
                    if let Some(next) = chars.next() {
                        current.push(next);
                    }
                } else {
                    current.push(ch);
                }
            }
            None => match ch {
                ']' => break,
                '"' | '\'' | '`' => {
                    current.clear();
                    quote = Some(ch);
                }
                _ => {}
            },
        }
    }
    out.into_iter()
        .map(|item| {
            item.trim()
                .trim_start_matches("./")
                .trim_start_matches('/')
                .to_string()
        })
        .filter(|item| !item.is_empty())
        .collect()
}

/// 极简 glob：`*` / `**` 匹配任意字符（含 `/`），`?` 匹配单字符。
/// 足够处理 `srcExclude` 里的 `README.md`、`docs/**` 这类写法。
fn glob_match(pattern: &str, text: &str) -> bool {
    let pattern: Vec<char> = pattern.chars().collect();
    let text: Vec<char> = text.chars().collect();
    let (mut pi, mut ti) = (0usize, 0usize);
    let mut star: Option<usize> = None;
    let mut mark = 0usize;
    while ti < text.len() {
        if pi < pattern.len() && (pattern[pi] == '?' || pattern[pi] == text[ti]) {
            pi += 1;
            ti += 1;
        } else if pi < pattern.len() && pattern[pi] == '*' {
            while pi < pattern.len() && pattern[pi] == '*' {
                pi += 1;
            }
            star = Some(pi);
            mark = ti;
        } else if let Some(next) = star {
            pi = next;
            mark += 1;
            ti = mark;
        } else {
            return false;
        }
    }
    while pi < pattern.len() && pattern[pi] == '*' {
        pi += 1;
    }
    pi == pattern.len()
}

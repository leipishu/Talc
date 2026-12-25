//! 扫描组的文章收集：走目录、读 frontmatter、解析封面与内容签名。
//!
//! 只收组目录内的 `.md` / `.mdx`；`_` 开头的目录描述符（Hugo `_index.md`）跳过。
//! 同一文件只归第一个命中的扫描组，避免重复出现在索引里。

use std::path::Path;

use talc_md::{fields, list_value, split};

use super::resolve::{convention_cover, front_value, resolve_cover_ref};
use super::score::Signature;
use super::{CoverRef, ScanGroup};
use crate::articles::{inner_of, ArticleKind, Classifier, DocFacts};
use crate::assets::AssetDir;
use crate::profile::RootKind;

pub(crate) const MAX_DEPTH: usize = 8;
pub(crate) const MAX_ARTICLES: usize = 2_000;
const MAX_BYTES: u64 = 512 * 1024;
const EXCERPT_CHARS: usize = 2_000;

/// 读完 frontmatter 与正文摘录后的原始文章，打分与索引都在它之上计算。
pub(crate) struct RawArticle {
    pub path: String,
    pub group_id: String,
    pub kind: ArticleKind,
    pub title: String,
    pub date: String,
    pub draft: bool,
    pub tags: Vec<String>,
    pub categories: Vec<String>,
    pub section: String,
    pub explicit: Option<CoverRef>,
    pub convention: Option<CoverRef>,
    pub effective: Option<CoverRef>,
    pub signature: Signature,
}

fn clean_value(raw: &str) -> String {
    let trimmed = raw.trim();
    let unquoted = if trimmed.len() >= 2
        && ((trimmed.starts_with('"') && trimmed.ends_with('"'))
            || (trimmed.starts_with('\'') && trimmed.ends_with('\'')))
    {
        &trimmed[1..trimmed.len() - 1]
    } else {
        trimmed
    };
    unquoted.trim().to_string()
}

fn rel_path(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

fn is_excluded(rel: &str, group: &ScanGroup) -> bool {
    group.exclude.iter().any(|pattern| {
        let pattern = pattern
            .trim()
            .trim_start_matches("./")
            .trim_end_matches('/');
        if pattern.is_empty() {
            return false;
        }
        rel == pattern
            || rel.starts_with(&format!("{pattern}/"))
            || rel.rsplit('/').next() == Some(pattern)
    })
}

pub(crate) fn collect_md(
    root: &Path,
    dir: &Path,
    group: &ScanGroup,
    depth: usize,
    out: &mut Vec<String>,
) {
    if depth > MAX_DEPTH || out.len() >= MAX_ARTICLES {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut children: Vec<_> = entries.flatten().collect();
    children.sort_by_key(|entry| entry.file_name());

    for entry in children {
        if out.len() >= MAX_ARTICLES {
            break;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let is_dir = entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false);
        let path = entry.path();
        let rel = rel_path(root, &path);
        if is_excluded(&rel, group) {
            continue;
        }
        if is_dir {
            if name.starts_with('.') || name == "node_modules" {
                continue;
            }
            collect_md(root, &path, group, depth + 1, out);
            continue;
        }
        if name.starts_with('_') || !(name.ends_with(".md") || name.ends_with(".mdx")) {
            continue;
        }
        out.push(rel);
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
        .filter(|value| !value.is_empty())
}

/// 列表字段：行内 `[a, b]` 与块列表 `- a` 都认；嵌套的 `- [a, b]` 摊平。
fn list_field(inner: &str, key: &str) -> Vec<String> {
    let pairs = fields(inner);
    let mut out: Vec<String> = Vec::new();
    let mut push = |items: Vec<String>| {
        for item in items {
            if !item.is_empty() && !out.contains(&item) {
                out.push(item);
            }
        }
    };
    if let Some((_, raw)) = pairs.iter().find(|(name, _)| name == key) {
        if !raw.trim().is_empty() {
            push(list_value(raw));
            return out;
        }
    }
    let lines: Vec<&str> = inner.lines().collect();
    let Some(start) = lines.iter().position(|line| {
        line.trim_start()
            .strip_prefix(key)
            .map(|rest| rest.trim_start().starts_with(':'))
            .unwrap_or(false)
    }) else {
        return out;
    };
    let base = lines[start].len() - lines[start].trim_start().len();
    for line in &lines[start + 1..] {
        let trimmed = line.trim_start();
        if trimmed.is_empty() {
            continue;
        }
        let indent = line.len() - trimmed.len();
        if indent <= base {
            break;
        }
        let Some(item) = trimmed.strip_prefix('-') else {
            break;
        };
        let item = item.trim();
        if item.starts_with('[') {
            push(list_value(item));
        } else {
            push(vec![clean_value(item)]);
        }
    }
    out
}

/// 正文摘录：剥掉围栏代码块，压平空白，截前 2000 字。打分只做关键词命中。
fn excerpt(body: &str) -> String {
    let mut kept: Vec<&str> = Vec::new();
    let mut in_code = false;
    for line in body.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_code = !in_code;
            continue;
        }
        if !in_code {
            kept.push(line);
        }
    }
    let joined = kept.join(" ");
    let collapsed: String = joined.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed.chars().take(EXCERPT_CHARS).collect()
}

fn section_of(rel: &str, group_dir: &str) -> String {
    let rest = if group_dir == "." || group_dir.is_empty() {
        rel
    } else {
        rel.strip_prefix(&format!("{group_dir}/")).unwrap_or(rel)
    };
    rest.split_once('/')
        .map(|(first, _)| first.to_string())
        .unwrap_or_default()
}

/// 解析一篇文章时除文件本身之外的扫描上下文。
pub(crate) struct ParseCtx<'a, 'p> {
    pub group_dir: &'a str,
    pub group: &'a ScanGroup,
    pub cover_fields: &'a [String],
    pub classifier: &'a Classifier<'p>,
    pub scope: (&'a str, RootKind),
}

/// 解析一篇文章。读不了、超限、不是文件都返回 `None`。
pub(crate) fn parse_raw(
    root: &Path,
    rel: &str,
    assets: &[AssetDir],
    ctx: &ParseCtx<'_, '_>,
) -> Option<RawArticle> {
    let group_dir = ctx.group_dir;
    let group = ctx.group;
    let cover_fields = ctx.cover_fields;
    let full = root.join(rel);
    let meta = std::fs::metadata(&full).ok()?;
    if !meta.is_file() || meta.len() > MAX_BYTES {
        return None;
    }
    let raw = std::fs::read_to_string(&full).ok()?;
    let front = split(&raw);
    let pairs = fields(&front.inner);
    let find = |key: &str| {
        pairs
            .iter()
            .find(|(name, _)| name == key)
            .map(|(_, value)| clean_value(value))
            .filter(|value| !value.is_empty())
    };

    let stem = rel
        .rsplit('/')
        .next()
        .unwrap_or(rel)
        .rsplit_once('.')
        .map(|(name, _)| name)
        .unwrap_or(rel)
        .to_string();
    let title = find("title")
        .or_else(|| first_heading(&front.body))
        .unwrap_or_else(|| stem.clone());
    let date = find("date").or_else(|| find("pubDate")).unwrap_or_default();
    let draft = pairs
        .iter()
        .any(|(name, value)| name == "draft" && value.trim() == "true");
    let tags = list_field(&front.inner, "tags");
    let categories = list_field(&front.inner, "categories");
    let summary = find("description")
        .or_else(|| find("summary"))
        .or_else(|| find("excerpt"))
        .unwrap_or_default();
    let slug = find("slug").unwrap_or_else(|| stem.clone());
    let body_excerpt = excerpt(&front.body);

    let mut explicit: Option<CoverRef> = None;
    for field in cover_fields {
        let Some(value) = front_value(&front.inner, field) else {
            continue;
        };
        if let Some(cover) = resolve_cover_ref(root, rel, &value, Some(field.clone()), assets) {
            explicit = Some(cover);
            break;
        }
    }
    let convention = if explicit.is_none() {
        convention_cover(root, rel, assets)
    } else {
        None
    };
    let effective = explicit.clone().or_else(|| convention.clone());

    let section = section_of(rel, group_dir);
    let (root_path, root_kind) = ctx.scope;
    let kind = ctx.classifier.classify(&DocFacts {
        path: rel,
        inner: inner_of(root_path, rel),
        root_kind: Some(root_kind),
        root_path: Some(root_path),
        stem: &stem,
        has_front: !front.inner.trim().is_empty(),
        has_date: !date.is_empty(),
        has_tags: !tags.is_empty(),
    });
    let signature = Signature::new(
        &title,
        &slug,
        &summary,
        &body_excerpt,
        &tags,
        &categories,
        rel,
    );

    Some(RawArticle {
        path: rel.to_string(),
        group_id: group.id.clone(),
        kind,
        title,
        date,
        draft,
        tags,
        categories,
        section,
        explicit,
        convention,
        effective,
        signature,
    })
}

/// 解析结果里的仓库路径是否落在某个目录内（用于把封面归到文件夹）。
pub(crate) fn parent_dir(path: &str) -> String {
    path.rsplit_once('/')
        .map(|(dir, _)| dir.to_string())
        .unwrap_or_default()
}

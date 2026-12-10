//! 新建文章：模板优先，模板缺失时按框架给一套正确的 front-matter。
//!
//! 以前这里对所有框架都写 `title / date / lastmod / tags / categories / draft`，
//! 对 5/6 的框架是错的：Astro 要 `pubDate`，Hexo 认 `published` 不认 `draft`，
//! Docusaurus 的 docs 根本不看 `date`。Hugo 的 `archetypes/` 与 Hexo 的
//! `scaffolds/` 本来就是模板机制，直接用它们，用户的既有习惯不用改。

use std::path::{Path, PathBuf};

use talc_core::{codes, AppError, Result};

use crate::profile::{detect, RootKind, SiteProfile};

const TEMPLATE_TAIL: &str = "\n\n";

/// 文件名里的非法字符换成连字符，连续空白折叠，最多 60 字符。
fn slugify(title: &str) -> String {
    let mut out = String::with_capacity(title.len());
    let mut last_dash = false;

    for ch in title.chars() {
        let blocked = matches!(ch, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|');
        if blocked || ch.is_whitespace() {
            if !last_dash && !out.is_empty() {
                out.push('-');
                last_dash = true;
            }
            continue;
        }
        out.push(ch);
        last_dash = false;
    }

    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        return "untitled".to_string();
    }
    trimmed.chars().take(60).collect()
}

fn unique_path(dir: &Path, stem: &str) -> PathBuf {
    let first = dir.join(format!("{stem}.md"));
    if !first.exists() {
        return first;
    }
    for index in 2..1000 {
        let candidate = dir.join(format!("{stem}-{index}.md"));
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("{stem}-{}.md", std::process::id()))
}

fn relative_dir(input: &str) -> Result<PathBuf> {
    let path = Path::new(input.trim());
    if input.trim().is_empty() || path.is_absolute() {
        return Err(AppError::new(codes::PATH_OUTSIDE, input.to_string()));
    }
    if path.components().any(|part| {
        matches!(
            part,
            std::path::Component::ParentDir
                | std::path::Component::RootDir
                | std::path::Component::Prefix(_)
        )
    }) {
        return Err(AppError::new(codes::PATH_OUTSIDE, input.to_string()));
    }
    Ok(path.to_path_buf())
}

/// 把模板里的 `{{ ... }}` 换成真实值。
///
/// Hugo 的默认原型写的是 `{{ replace .File.ContentBaseName "-" " " | title }}`——
/// 一条管道，算出来就是标题。这里不实现管道，凡是带 `ContentBaseName` 的一律
/// 用文件名（也就是 slug）填，结果一致。
fn render(template: &str, title: &str, date: &str, stem: &str) -> String {
    let mut out = template.to_string();
    for (needle, value) in [
        ("{{ .Date }}", date),
        ("{{ .Title }}", title),
        ("{{ title }}", title),
        ("{{ date }}", date),
        ("{{ layout }}", "post"),
    ] {
        out = out.replace(needle, value);
    }
    fill_content_base_name(&out, stem)
}

fn fill_content_base_name(text: &str, stem: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;

    while let Some(start) = rest.find("{{") {
        let Some(offset) = rest[start..].find("}}") else {
            break;
        };
        let end = start + offset + 2;
        let placeholder = &rest[start..end];

        out.push_str(&rest[..start]);
        if placeholder.contains("ContentBaseName") {
            out.push_str(stem);
        } else {
            out.push_str(placeholder);
        }
        rest = &rest[end..];
    }
    out.push_str(rest);
    out
}

/// 没有模板时的兜底：每个框架写自己的字段，不抄别人的。
fn defaults(id: &str, kind: RootKind, title: &str, date: &str, draft: bool) -> String {
    let day = date.split(' ').next().unwrap_or(date);

    match id {
        "hugo" => format!(
            "---\ntitle: {title}\ndate: {date}\ndraft: {draft}\ntags: []\ncategories: []\n---{TEMPLATE_TAIL}"
        ),
        // Hexo 没有 draft 字段：草稿靠 published 与 _drafts 目录
        "hexo" => format!(
            "---\ntitle: {title}\ndate: {date}\ntags: []\ncategories: []\npublished: {}\n---{TEMPLATE_TAIL}",
            !draft
        ),
        "vitepress" | "vuepress" => {
            format!("---\ntitle: {title}\ndate: {date}\n---{TEMPLATE_TAIL}")
        }
        // docs 是侧栏文章，位置比日期重要
        "docusaurus" if kind == RootKind::Docs => {
            format!("---\ntitle: {title}\nsidebar_position: 1\n---{TEMPLATE_TAIL}")
        }
        "docusaurus" => format!(
            "---\ntitle: {title}\ndate: {day}\nauthors: []\ntags: []\ndraft: {draft}\n---{TEMPLATE_TAIL}"
        ),
        "astro" => format!(
            "---\ntitle: {title}\npubDate: {day}\ndraft: {draft}\ntags: []\n---{TEMPLATE_TAIL}"
        ),
        _ => format!(
            "---\ntitle: {title}\ndate: {date}\ndraft: {draft}\ntags: []\ncategories: []\n---{TEMPLATE_TAIL}"
        ),
    }
}

/// 模板文件按优先级找：Hexo 的草稿用 `draft.md`，其余用画像里那一个。
fn template_body(
    root: &Path,
    profile: Option<&SiteProfile>,
    kind: RootKind,
    title: &str,
    date: &str,
    stem: &str,
    draft: bool,
) -> String {
    let Some(profile) = profile else {
        return defaults("", RootKind::Mixed, title, date, draft);
    };

    let mut candidates: Vec<String> = Vec::new();
    if profile.id == "hexo" && draft {
        candidates.push("scaffolds/draft.md".to_string());
    }
    if let Some(template) = &profile.template {
        candidates.push(template.clone());
    }

    for relative in candidates {
        if let Ok(text) = std::fs::read_to_string(root.join(&relative)) {
            if !text.trim().is_empty() {
                return render(&text, title, date, stem);
            }
        }
    }
    defaults(profile.id, kind, title, date, draft)
}

/// 写一篇新文章，返回它的绝对路径。日期由调用方给，crate 不碰时区。
pub fn create_article(
    root: &Path,
    title: &str,
    date: &str,
    dir: Option<&str>,
    draft: bool,
) -> Result<String> {
    if !root.is_dir() {
        return Err(AppError::new(
            codes::VAULT_NOT_FOUND,
            root.display().to_string(),
        ));
    }

    let profile = detect(root);
    let content_root = match dir.map(str::trim).filter(|value| !value.is_empty()) {
        Some(value) => relative_dir(value)?,
        None => PathBuf::from(
            profile
                .as_ref()
                .and_then(|item| item.roots.first().map(|root| root.path.clone()))
                .unwrap_or_else(|| ".".to_string()),
        ),
    };

    let relative = content_root.to_string_lossy().replace('\\', "/");
    let kind = profile
        .as_ref()
        .and_then(|item| item.roots.iter().find(|root| root.path == relative))
        .map(|root| root.kind)
        .unwrap_or(RootKind::Mixed);

    let target = root.join(&content_root);
    std::fs::create_dir_all(&target)
        .map_err(|err| AppError::io(codes::ARTICLE_UNWRITABLE, &err))?;

    let stem = slugify(title);
    let path = unique_path(&target, &stem);
    let display_title = if title.trim().is_empty() {
        "未命名"
    } else {
        title.trim()
    };

    let body = template_body(
        root,
        profile.as_ref(),
        kind,
        display_title,
        date,
        &stem,
        draft,
    );

    std::fs::write(&path, body).map_err(|err| AppError::io(codes::ARTICLE_UNWRITABLE, &err))?;
    Ok(path.to_string_lossy().to_string())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::fs;

    fn sandbox(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-new-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("source/_posts")).unwrap();
        fs::write(dir.join("_config.yml"), "title: x\n").unwrap();
        dir
    }

    fn hugo(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-new-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("content/posts")).unwrap();
        fs::create_dir_all(dir.join("archetypes")).unwrap();
        fs::write(dir.join("hugo.toml"), "title = \"x\"\n").unwrap();
        dir
    }

    #[test]
    fn hexo_writes_published_instead_of_draft() {
        let dir = sandbox("basic");
        let created = create_article(&dir, "我的新文章", "2026-11-30 21:00", None, true).unwrap();

        let path = Path::new(&created);
        assert_eq!(path.file_name().unwrap(), "我的新文章.md");
        assert_eq!(path.parent().unwrap().file_name().unwrap(), "_posts");
        let text = fs::read_to_string(&created).unwrap();
        assert!(text.contains("title: 我的新文章"));
        assert!(text.contains("published: false"));
        assert!(!text.contains("draft:"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn honors_custom_dir_and_published_state() {
        let dir = sandbox("custom");
        fs::create_dir_all(dir.join("posts")).unwrap();
        let created =
            create_article(&dir, "自定义", "2026-11-30 21:00", Some("posts"), false).unwrap();
        let path = Path::new(&created);
        assert_eq!(path.parent().unwrap().file_name().unwrap(), "posts");
        let text = fs::read_to_string(&created).unwrap();
        assert!(text.contains("published: true"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn renders_the_hugo_archetype() {
        let dir = hugo("archetype");
        fs::write(
            dir.join("archetypes/default.md"),
            "---\ntitle: \"{{ replace .File.ContentBaseName \"-\" \" \" | title }}\"\ndate: {{ .Date }}\ndraft: true\n---\n",
        )
        .unwrap();

        let created = create_article(&dir, "Hello World", "2026-11-30 21:00", None, true).unwrap();
        let text = fs::read_to_string(&created).unwrap();
        assert!(text.contains("title: \"Hello-World\""));
        assert!(text.contains("date: 2026-11-30 21:00"));
        assert!(text.contains("draft: true"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_dir_outside_repo() {
        let dir = sandbox("outside");
        let error =
            create_article(&dir, "逃逸", "2026-11-30 21:00", Some("../escape"), true).unwrap_err();
        assert_eq!(error.code, "path.outside");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn avoids_name_collisions() {
        let dir = sandbox("collision");
        let first = create_article(&dir, "重复", "2026-11-30 21:00", None, true).unwrap();
        let second = create_article(&dir, "重复", "2026-11-30 21:00", None, true).unwrap();
        assert_ne!(first, second);
        assert!(second.replace('\\', "/").ends_with("重复-2.md"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn falls_back_for_empty_title() {
        let dir = sandbox("empty");
        let created = create_article(&dir, "   ", "2026-11-30 21:00", None, true).unwrap();
        assert!(created.replace('\\', "/").ends_with("untitled.md"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn docusaurus_docs_get_a_sidebar_position() {
        let dir = std::env::temp_dir().join(format!("talc-new-docs-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("docs")).unwrap();
        fs::write(dir.join("docusaurus.config.js"), "").unwrap();

        let created = create_article(&dir, "开始", "2026-11-30 21:00", Some("docs"), true).unwrap();
        let text = fs::read_to_string(&created).unwrap();
        assert!(text.contains("sidebar_position: 1"));
        assert!(!text.contains("draft:"));
        let _ = fs::remove_dir_all(&dir);
    }
}

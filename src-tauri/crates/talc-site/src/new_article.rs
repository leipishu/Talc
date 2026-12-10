//! Creating new articles from a template.

use std::path::Path;

use talc_core::{codes, AppError, Result};

use crate::detect;

const TEMPLATE_TAIL: &str = "\n\n";

/// Strip characters that are illegal in file names and collapse whitespace.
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

fn unique_path(dir: &Path, stem: &str) -> std::path::PathBuf {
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

fn relative_dir(input: &str) -> Result<std::path::PathBuf> {
    let path = std::path::Path::new(input.trim());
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

/// Write a new article into a content root and return its absolute path.
/// The date is supplied by the caller so the crate needs no timezone handling.
/// `dir` overrides the detected first content root; it must stay inside the repo.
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

    let content_root = match dir.map(str::trim).filter(|value| !value.is_empty()) {
        Some(value) => relative_dir(value)?,
        None => std::path::PathBuf::from(
            detect(root)
                .and_then(|profile| profile.roots.first().map(|item| item.path.clone()))
                .unwrap_or_else(|| ".".to_string()),
        ),
    };

    let dir = root.join(&content_root);
    std::fs::create_dir_all(&dir).map_err(|err| AppError::io(codes::ARTICLE_UNWRITABLE, &err))?;

    let stem = slugify(title);
    let path = unique_path(&dir, &stem);
    let display_title = if title.trim().is_empty() {
        "未命名"
    } else {
        title.trim()
    };

    let draft_value = if draft { "true" } else { "false" };
    let body = format!(
        "---\ntitle: {display_title}\ndate: {date}\nlastmod: {date}\ntags: []\ncategories: []\ndraft: {draft_value}\n---{TEMPLATE_TAIL}"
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

    #[test]
    fn writes_template_into_content_root() {
        let dir = sandbox("basic");
        let created = create_article(&dir, "我的新文章", "2026-11-30 21:00", None, true).unwrap();

        let path = std::path::Path::new(&created);
        assert_eq!(path.file_name().unwrap(), "我的新文章.md");
        assert_eq!(path.parent().unwrap().file_name().unwrap(), "_posts");
        let text = fs::read_to_string(&created).unwrap();
        assert!(text.contains("title: 我的新文章"));
        assert!(text.contains("draft: true"));
        assert!(text.contains("date: 2026-11-30 21:00"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn honors_custom_dir_and_draft() {
        let dir = sandbox("custom");
        let created =
            create_article(&dir, "自定义", "2026-11-30 21:00", Some("posts"), false).unwrap();
        let path = std::path::Path::new(&created);
        assert_eq!(path.parent().unwrap().file_name().unwrap(), "posts");
        let text = fs::read_to_string(&created).unwrap();
        assert!(text.contains("draft: false"));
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
}

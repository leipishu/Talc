//! Creating new articles from a template.

use std::path::Path;

use talc_core::{AppError, Result};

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

/// Write a new article into the first content root and return its absolute path.
/// The date is supplied by the caller so the crate needs no timezone handling.
pub fn create_article(root: &Path, title: &str, date: &str) -> Result<String> {
    if !root.is_dir() {
        return Err(AppError::new("vault.not_found", root.display().to_string()));
    }

    let content_root = detect(root)
        .and_then(|profile| profile.content_roots.first().cloned())
        .unwrap_or_else(|| ".".to_string());

    let dir = root.join(&content_root);
    std::fs::create_dir_all(&dir).map_err(|err| AppError::io("article.unwritable", &err))?;

    let stem = slugify(title);
    let path = unique_path(&dir, &stem);
    let display_title = if title.trim().is_empty() {
        "未命名"
    } else {
        title.trim()
    };

    let body = format!(
        "---\ntitle: {display_title}\ndate: {date}\nlastmod: {date}\ntags: []\ncategories: []\ndraft: true\n---{TEMPLATE_TAIL}"
    );

    std::fs::write(&path, body).map_err(|err| AppError::io("article.unwritable", &err))?;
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
        let created = create_article(&dir, "我的新文章", "2026-11-30 21:00").unwrap();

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
    fn avoids_name_collisions() {
        let dir = sandbox("collision");
        let first = create_article(&dir, "重复", "2026-11-30 21:00").unwrap();
        let second = create_article(&dir, "重复", "2026-11-30 21:00").unwrap();
        assert_ne!(first, second);
        assert!(second.replace('\\', "/").ends_with("重复-2.md"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn falls_back_for_empty_title() {
        let dir = sandbox("empty");
        let created = create_article(&dir, "   ", "2026-11-30 21:00").unwrap();
        assert!(created.replace('\\', "/").ends_with("untitled.md"));
        let _ = fs::remove_dir_all(&dir);
    }
}

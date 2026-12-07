//! Pre-publish checks for a single document.
//!
//! Everything here is advisory: the goal is to catch the mistakes that only
//! show up after the site is built, while the author is still in the file.

use std::path::{Path, PathBuf};

use serde::Serialize;
use talc_md::split;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct Issue {
    /// `error`, `warn` or `note`.
    pub level: &'static str,
    pub code: &'static str,
    pub message: String,
    /// 1-based line number, 0 when it applies to the whole document.
    pub line: usize,
}

fn issue(
    level: &'static str,
    code: &'static str,
    message: impl Into<String>,
    line: usize,
) -> Issue {
    Issue {
        level,
        code,
        message: message.into(),
        line,
    }
}

/// `![alt](target)` and `[text](target)` pairs on one line.
fn targets(line: &str) -> Vec<(bool, String)> {
    let mut out = Vec::new();
    let bytes = line.as_bytes();
    let mut index = 0;

    while let Some(found) = line[index..].find("](") {
        let start = index + found;
        // `](` closes either an image or a link; the opening bracket decides which.
        let is_image = line[..start]
            .rfind('[')
            .map(|open| open > 0 && bytes[open - 1] == b'!')
            .unwrap_or(false);
        let Some(close) = line[start + 2..].find(')') else {
            break;
        };
        let target = line[start + 2..start + 2 + close].trim().to_string();
        if !target.is_empty() {
            out.push((is_image, target));
        }
        index = start + 2 + close;
    }

    out
}

fn is_external(target: &str) -> bool {
    target.starts_with("http://")
        || target.starts_with("https://")
        || target.starts_with("mailto:")
        || target.starts_with('#')
        || target.starts_with("data:")
}

fn resolve(base: Option<&Path>, target: &str) -> Option<PathBuf> {
    let clean = target.split('#').next().unwrap_or(target);
    if clean.is_empty() {
        return None;
    }
    let path = Path::new(clean);
    if path.is_absolute() {
        return None;
    }
    base.map(|dir| dir.join(path))
}

fn check_links(base: Option<&Path>, source: &str, out: &mut Vec<Issue>) {
    for (number, line) in source.lines().enumerate() {
        for (is_image, target) in targets(line) {
            if is_external(&target) {
                continue;
            }
            let Some(full) = resolve(base, &target) else {
                continue;
            };
            if full.exists() {
                continue;
            }
            if is_image {
                out.push(issue(
                    "warn",
                    "check.missing_image",
                    format!("找不到图片 {target}"),
                    number + 1,
                ));
            } else if target.ends_with(".md") || target.ends_with(".mdx") {
                out.push(issue(
                    "warn",
                    "check.broken_link",
                    format!("链接目标不存在 {target}"),
                    number + 1,
                ));
            }
        }
    }
}

fn check_fences(source: &str, out: &mut Vec<Issue>) {
    let mut open: Option<usize> = None;
    for (number, line) in source.lines().enumerate() {
        if line.trim_start().starts_with("```") {
            open = match open {
                Some(_) => None,
                None => Some(number + 1),
            };
        }
    }
    if let Some(line) = open {
        out.push(issue(
            "error",
            "check.unclosed_fence",
            "代码块没有闭合",
            line,
        ));
    }
}

fn check_front_matter(source: &str, out: &mut Vec<Issue>) {
    let front = split(source);
    if !front.present {
        out.push(issue(
            "warn",
            "check.no_front_matter",
            "缺少 front-matter",
            1,
        ));
        return;
    }

    let fields = talc_md::fields(&front.inner);
    for required in ["title", "date"] {
        let present = fields
            .iter()
            .any(|(key, value)| key == required && !value.is_empty());
        if !present {
            out.push(issue(
                "error",
                "check.missing_field",
                format!("front-matter 缺少 {required}"),
                1,
            ));
        }
    }
}

fn check_todos(source: &str, out: &mut Vec<Issue>) {
    for (number, line) in source.lines().enumerate() {
        if line.contains("TODO") || line.contains("FIXME") {
            out.push(issue(
                "note",
                "check.todo",
                "这里还留着待办标记",
                number + 1,
            ));
        }
    }
}

/// Run every check. `document` is used to resolve relative links and images.
pub fn check(document: Option<&Path>, source: &str) -> Vec<Issue> {
    let base = document.and_then(|path| path.parent());
    let mut out = Vec::new();

    check_front_matter(source, &mut out);
    check_fences(source, &mut out);
    check_links(base, source, &mut out);
    check_todos(source, &mut out);

    out.sort_by_key(|item| item.line);
    out
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::fs;

    fn sandbox(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-check-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn flags_unclosed_fence() {
        let issues = check(
            None,
            "---\ntitle: a\ndate: b\n---\n\n```rust\nfn main() {}\n",
        );
        assert!(issues
            .iter()
            .any(|item| item.code == "check.unclosed_fence"));
    }

    #[test]
    fn flags_missing_front_matter_fields() {
        let issues = check(None, "---\ntitle: a\n---\n\n正文\n");
        assert!(issues.iter().any(|item| item.code == "check.missing_field"));
    }

    #[test]
    fn flags_missing_image_but_ignores_remote() {
        let dir = sandbox("image");
        let doc = dir.join("a.md");
        fs::write(&doc, "").unwrap();

        let source =
            "---\ntitle: a\ndate: b\n---\n\n![x](./nope.png)\n\n![y](https://example.com/y.png)\n";
        let issues = check(Some(&doc), source);
        assert_eq!(
            issues
                .iter()
                .filter(|item| item.code == "check.missing_image")
                .count(),
            1
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn passes_a_clean_document() {
        let dir = sandbox("clean");
        let doc = dir.join("a.md");
        fs::write(&doc, "").unwrap();

        let source = "---\ntitle: a\ndate: b\n---\n\n```rust\nfn main() {}\n```\n\n正文\n";
        assert!(check(Some(&doc), source).is_empty());
        let _ = fs::remove_dir_all(&dir);
    }
}

//! Theme stylesheet collection.
//!
//! The preview reuses the site's own CSS instead of approximating the design.
//! This module only gathers the files; interpreting them is the renderer's job.

use std::path::{Path, PathBuf};

use serde::Serialize;

const SKIP_DIRS: [&str; 7] = [
    ".git",
    "node_modules",
    "dist",
    ".next",
    "target",
    ".cache",
    "vendor",
];
const MAX_FILES: usize = 8;
const MAX_BYTES: usize = 256 * 1024;
const MAX_DEPTH: usize = 6;

#[derive(Debug, Clone, Serialize)]
pub struct CssAsset {
    /// Path relative to the repository root, always with `/` separators.
    pub path: String,
    pub css: String,
}

fn walk(root: &Path, dir: &Path, depth: usize, out: &mut Vec<CssAsset>) {
    if depth > MAX_DEPTH || out.len() >= MAX_FILES {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };

    let mut children: Vec<PathBuf> = entries.flatten().map(|entry| entry.path()).collect();
    children.sort();

    for path in children {
        if out.len() >= MAX_FILES {
            return;
        }

        let name = path
            .file_name()
            .map(|value| value.to_string_lossy().to_string())
            .unwrap_or_default();

        if path.is_dir() {
            if SKIP_DIRS.contains(&name.as_str()) || name.starts_with('.') {
                continue;
            }
            walk(root, &path, depth + 1, out);
            continue;
        }

        if !name.ends_with(".css") {
            continue;
        }
        let Ok(meta) = path.metadata() else { continue };
        if meta.len() as usize > MAX_BYTES {
            continue;
        }
        let Ok(css) = std::fs::read_to_string(&path) else {
            continue;
        };

        let relative = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");

        out.push(CssAsset {
            path: relative,
            css,
        });
    }
}

/// Gather up to eight stylesheets under `root`, sorted by path for determinism.
pub fn collect_css(root: &Path) -> Vec<CssAsset> {
    let mut out = Vec::new();
    walk(root, root, 0, &mut out);
    out
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::fs;

    fn sandbox(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-css-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn collects_theme_css_and_skips_noise() {
        let dir = sandbox("theme");
        fs::create_dir_all(dir.join("themes/a/source/css")).unwrap();
        fs::write(dir.join("themes/a/source/css/main.css"), "body{color:red}").unwrap();
        fs::create_dir_all(dir.join("node_modules/pkg")).unwrap();
        fs::write(dir.join("node_modules/pkg/x.css"), "skipped").unwrap();

        let assets = collect_css(&dir);
        assert_eq!(assets.len(), 1);
        assert!(assets[0].path.ends_with("main.css"));
        assert!(assets[0].css.contains("color:red"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn stops_at_the_file_limit() {
        let dir = sandbox("limit");
        for index in 0..12 {
            fs::write(dir.join(format!("{index}.css")), "a{}").unwrap();
        }
        assert_eq!(collect_css(&dir).len(), MAX_FILES);
        let _ = fs::remove_dir_all(&dir);
    }
}

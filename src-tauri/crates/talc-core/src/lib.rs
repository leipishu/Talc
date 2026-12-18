//! Shared primitives: structured errors and path helpers.
//!
//! The UI never receives natural-language text from Rust. Errors carry a stable
//! code plus a developer-facing detail; the frontend maps codes to its own
//! dictionary (`src/i18n/*.json`) and shows that.

use std::path::{Path, PathBuf};

pub mod codes;
pub mod process;

use serde::Serialize;

/// A failure that crosses the IPC boundary.
#[derive(Debug, Clone, Serialize)]
pub struct AppError {
    /// Stable, dot-separated identifier such as `vault.not_found`.
    pub code: &'static str,
    /// Developer-facing context. Never shown to users verbatim.
    pub detail: String,
}

impl AppError {
    pub fn new(code: &'static str, detail: impl Into<String>) -> Self {
        Self {
            code,
            detail: detail.into(),
        }
    }

    pub fn io(code: &'static str, err: &std::io::Error) -> Self {
        Self::new(code, err.to_string())
    }
}

pub type Result<T> = std::result::Result<T, AppError>;

/// Expand `~`, make the path absolute against the current directory and drop
/// `.`/`..` segments without touching the filesystem.
pub fn normalize(input: &str) -> Result<PathBuf> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err(AppError::new(codes::PATH_EMPTY, "path is empty"));
    }

    let expanded = match trimmed.strip_prefix("~/") {
        Some(rest) => match std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")) {
            Some(home) => PathBuf::from(home).join(rest),
            None => PathBuf::from(trimmed),
        },
        None => PathBuf::from(trimmed),
    };

    let absolute = if expanded.is_absolute() {
        expanded
    } else {
        std::env::current_dir()
            .map_err(|err| AppError::io(codes::PATH_CWD, &err))?
            .join(expanded)
    };

    Ok(canonicalize_lossy(&absolute))
}

/// Collapse `.` and `..` lexically. Keeps the result stable even when the path
/// does not exist yet, which is required for "save as" flows.
pub fn canonicalize_lossy(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                if !out.pop() {
                    out.push("..");
                }
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn collapses_dot_segments() {
        let result = canonicalize_lossy(Path::new("/a/./b/../c"));
        assert_eq!(result, PathBuf::from("/a/c"));
    }

    #[test]
    fn rejects_empty() {
        assert_eq!(normalize("  ").unwrap_err().code, "path.empty");
    }

    #[test]
    fn keeps_leading_parent_segment() {
        let result = canonicalize_lossy(Path::new("../a/./b"));
        assert_eq!(result, PathBuf::from("../a/b"));
    }

    #[test]
    fn collapses_relative_segments_against_cwd() {
        let expected = std::env::current_dir().unwrap().join("b");
        assert_eq!(normalize("./a/../b").unwrap(), expected);
    }
}

//! 正文里的图片：把引用解析成磁盘路径、读出字节、判断格式。
//!
//! 解析顺序与预览不同一处：预览只认库根（`src/editor/assets.ts` 的 `assetRoot`），
//! 导出多给一步"源文件所在目录"——笔记里写 `![](./img/a.png)` 是常见写法，
//! 而这篇笔记可能不在库根下面。

use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Png,
    Jpeg,
    Gif,
    Svg,
    Webp,
    Other,
}

impl Kind {
    pub fn of(path: &Path) -> Kind {
        let ext = path
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        match ext.as_str() {
            "png" => Kind::Png,
            "jpg" | "jpeg" => Kind::Jpeg,
            "gif" => Kind::Gif,
            "svg" => Kind::Svg,
            "webp" => Kind::Webp,
            _ => Kind::Other,
        }
    }

    pub fn mime(self) -> &'static str {
        match self {
            Kind::Png => "image/png",
            Kind::Jpeg => "image/jpeg",
            Kind::Gif => "image/gif",
            Kind::Svg => "image/svg+xml",
            Kind::Webp => "image/webp",
            Kind::Other => "application/octet-stream",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReadError {
    /// 远程地址与 data URL：没有本地文件可读，交给各自的渲染器处理。
    Remote,
    Missing,
    Unreadable,
}

pub struct Store {
    dir: PathBuf,
    root: PathBuf,
}

impl Store {
    /// `source` 是正在导出的 Markdown 文件路径。
    pub fn new(source: &Path, root: Option<&Path>) -> Self {
        let dir = source
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| PathBuf::from("."));
        let root = root.map(Path::to_path_buf).unwrap_or_else(|| dir.clone());
        Self { dir, root }
    }

    /// 引用 → 磁盘路径。找不到返回 None。
    pub fn resolve(&self, src: &str) -> Option<PathBuf> {
        let trimmed = src.trim();
        if trimmed.is_empty() || is_remote(trimmed) {
            return None;
        }
        let decoded = decode(trimmed.trim_start_matches("./"));
        let candidate = Path::new(&decoded);

        if candidate.is_absolute() {
            return candidate.is_file().then(|| candidate.to_path_buf());
        }

        for base in [&self.root, &self.dir] {
            let path = base.join(candidate);
            if path.is_file() {
                return Some(path);
            }
        }
        None
    }

    pub fn read(&self, src: &str) -> Result<(PathBuf, Vec<u8>), ReadError> {
        if is_remote(src.trim()) {
            return Err(ReadError::Remote);
        }
        let path = self.resolve(src).ok_or(ReadError::Missing)?;
        let bytes = std::fs::read(&path).map_err(|_| ReadError::Unreadable)?;
        Ok((path, bytes))
    }
}

pub fn is_remote(src: &str) -> bool {
    let lower = src.to_ascii_lowercase();
    lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("data:")
        || lower.starts_with("blob:")
        || lower.starts_with("asset:")
}

/// 只处理最常见的 `%20`：Markdown 里的空格文件名通常被编辑器编码过。
fn decode(src: &str) -> String {
    src.replace("%20", " ").replace("%25", "%")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remote_sources_are_not_files() {
        assert!(is_remote("https://example.com/a.png"));
        assert!(is_remote("data:image/png;base64,AAAA"));
        assert!(!is_remote("./a.png"));
    }

    #[test]
    fn kind_follows_extension() {
        assert_eq!(Kind::of(Path::new("a.PNG")), Kind::Png);
        assert_eq!(Kind::of(Path::new("a.jpeg")), Kind::Jpeg);
        assert_eq!(Kind::of(Path::new("a.webp")), Kind::Webp);
        assert_eq!(Kind::of(Path::new("a.unknown")), Kind::Other);
    }
}

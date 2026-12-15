//! 正文里的图片：把引用解析成磁盘路径、读出字节、判断格式。
//!
//! 解析顺序与预览不同一处：预览只认库根（`src/editor/assets.ts` 的 `assetRoot`），
//! 导出多给一步"源文件所在目录"——笔记里写 `![](./img/a.png)` 是常见写法，
//! 而这篇笔记可能不在库根下面。

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use base64::Engine;

/// 远程图片的大小与等待上限。导出是同步命令，不能因为一张图卡住整篇。
const REMOTE_LIMIT: u64 = 12 * 1024 * 1024;
const REMOTE_TIMEOUT: Duration = Duration::from_secs(8);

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
    /// 没有文件扩展名时按魔数判断：远程图片的 URL 经常不带 `.png`。
    pub fn of_bytes(bytes: &[u8]) -> Kind {
        if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            return Kind::Png;
        }
        if bytes.starts_with(&[0xFF, 0xD8]) {
            return Kind::Jpeg;
        }
        if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
            return Kind::Gif;
        }
        if bytes.len() > 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
            return Kind::Webp;
        }
        let head = String::from_utf8_lossy(&bytes[..bytes.len().min(256)]).to_ascii_lowercase();
        if head.contains("<svg") {
            return Kind::Svg;
        }
        Kind::Other
    }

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

    /// 图片的字节 + 格式。本地文件按扩展名判断，远程地址按魔数判断。
    ///
    /// Word / PDF 里的图片必须内联，远程图片没有本地文件可读——以前这类
    /// 一律降级成 `[图片：alt]`，一篇带徽章的 README 导出后全是占位文字。
    pub fn load(&self, src: &str) -> Result<(Kind, Vec<u8>), ReadError> {
        let trimmed = src.trim();
        if let Some(data) = data_url(trimmed) {
            let kind = Kind::of_bytes(&data);
            return Ok((kind, data));
        }
        if is_remote(trimmed) {
            let bytes = fetch(trimmed).ok_or(ReadError::Missing)?;
            let kind = Kind::of_bytes(&bytes);
            return Ok((kind, bytes));
        }
        let (path, bytes) = self.read(trimmed)?;
        Ok((Kind::of(&path), bytes))
    }
}

/// `data:image/png;base64,…`：正文里直接内嵌的图片。
fn data_url(src: &str) -> Option<Vec<u8>> {
    let rest = src.strip_prefix("data:")?;
    let (meta, body) = rest.split_once(',')?;
    if !meta.contains(";base64") {
        return None;
    }
    base64::engine::general_purpose::STANDARD
        .decode(body.trim())
        .ok()
}

/// 下载远程图片。同一地址在一次导出里只会请求一次。
fn fetch(url: &str) -> Option<Vec<u8>> {
    static CACHE: OnceLock<Mutex<HashMap<String, Option<Vec<u8>>>>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Some(hit) = cache.lock().ok().and_then(|map| map.get(url).cloned()) {
        return hit;
    }

    // ureq 3 的 `TlsProvider` 默认是 Rustls，且"不会自动改选"——只开 native-tls
    // 特性时必须在配置里点名，否则请求会报"provider 未启用"。
    // 根证书用 ureq 自带的 webpki 根，不依赖各机器的系统证书库：
    // 同一篇笔记在开发机和 CI 上导出的结果一致。
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(REMOTE_TIMEOUT))
        .tls_config(
            ureq::tls::TlsConfig::builder()
                .provider(ureq::tls::TlsProvider::NativeTls)
                .build(),
        )
        .build()
        .into();
    let bytes = agent.get(url).call().ok().and_then(|mut response| {
        response
            .body_mut()
            .with_config()
            .limit(REMOTE_LIMIT)
            .read_to_vec()
            .ok()
    });

    if let Ok(mut map) = cache.lock() {
        map.insert(url.to_string(), bytes.clone());
    }
    bytes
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

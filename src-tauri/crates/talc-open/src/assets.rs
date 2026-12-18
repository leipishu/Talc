//! 本地图片解析：把正文里的引用映射成「真实存在的绝对路径」。
//!
//! 与 `src/editor/assets.ts` 的 `assetPaths` 同一口径：相对路径先按文档目录，
//! 再退回库根；站点前缀 `/images` → `static/images`；远程地址原样跳过。
//! 差别是这里在 Rust 里顺手做了 `fs::metadata` 探测——前端不再靠 `<img>` 的
//! error 事件逐个候选重试，拿到就是能打开的那一支。

use std::path::Path;

#[cfg(test)]
#[path = "assets_tests.rs"]
mod assets_tests;

use crate::model::{AssetPrefix, PreparedImage};

/// 远程地址与 data URL：不需要拼库根，也不该被当成文件路径去探测。
fn is_remote(src: &str) -> bool {
    let lower = src.to_ascii_lowercase();
    lower.starts_with("https:")
        || lower.starts_with("http:")
        || lower.starts_with("data:")
        || lower.starts_with("blob:")
        || lower.starts_with("asset:")
}

fn is_absolute(src: &str) -> bool {
    let bytes = src.as_bytes();
    if bytes.len() < 2 {
        return false;
    }
    if bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return true;
    }
    bytes[0] == b'/' || bytes[0] == b'\\'
}

fn strip_suffix(src: &str) -> &str {
    match src.find(['?', '#']) {
        Some(at) => &src[..at],
        None => src,
    }
}

/// 去百分号转义。非法转义原样返回（文件名里真有 `%` 的情况）。
fn decode_percent(src: &str) -> String {
    let bytes = src.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            let hi = hex(bytes[index + 1]);
            let lo = hex(bytes[index + 2]);
            if let (Some(hi), Some(lo)) = (hi, lo) {
                out.push(hi * 16 + lo);
                index += 3;
                continue;
            }
        }
        out.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

/// 折叠 `.` / `..`，保留盘符、UNC 前缀与前导 `/`。
fn normalize(input: &str) -> String {
    // 先统一成分隔符，和 TS 的 `replace(/\\/g, "/")` 同一口径
    let slashed = input.replace('\\', "/");
    let path = slashed.as_str();
    let unc = path.starts_with("//");
    let drive = if path.len() >= 2
        && path.as_bytes()[0].is_ascii_alphabetic()
        && path.as_bytes()[1] == b':'
    {
        &path[..2]
    } else {
        ""
    };
    let rest = if unc || !drive.is_empty() {
        &path[2..]
    } else {
        path
    };
    let absolute = rest.starts_with('/');
    let mut parts: Vec<&str> = Vec::new();
    for part in rest.split('/') {
        if part.is_empty() || part == "." {
            continue;
        }
        if part == ".." {
            if parts.last().is_some_and(|last| *last != "..") {
                parts.pop();
            } else if !absolute && drive.is_empty() {
                parts.push(part);
            }
            continue;
        }
        parts.push(part);
    }
    let prefix = if unc {
        "//".to_string()
    } else if !drive.is_empty() {
        format!("{drive}/")
    } else if absolute {
        "/".to_string()
    } else {
        String::new()
    };
    let body = parts.join("/");
    if prefix.is_empty() {
        if body.is_empty() {
            ".".into()
        } else {
            body
        }
    } else {
        format!("{prefix}{body}")
    }
}

fn slash(path: &str) -> String {
    path.replace('\\', "/")
}

fn dir_of(path: &str) -> String {
    let clean = slash(path);
    match clean.rfind('/') {
        None => String::new(),
        Some(0) => "/".into(),
        Some(at) => clean[..at].to_string(),
    }
}

fn trim_end(path: &str) -> &str {
    path.trim_end_matches('/')
}

/// 站点前缀 → 仓库内相对路径。没命中返回 None。调用方保证前缀已按长度降序。
fn mapped(src: &str, prefixes: &[AssetPrefix], root: &str) -> Option<String> {
    for item in prefixes {
        let slashed = slash(&item.url);
        let url = trim_end(&slashed);
        if url.is_empty() {
            continue;
        }
        if src == url {
            return Some(rooted(root, &slash(&item.path)));
        }
        let head = format!("{url}/");
        if let Some(rest) = src.strip_prefix(&head) {
            return Some(rooted(root, &format!("{}/{rest}", slash(&item.path))));
        }
    }
    None
}

fn rooted(root: &str, rel: &str) -> String {
    if root.is_empty() {
        normalize(&format!("/{rel}"))
    } else {
        normalize(&format!("{}/{rel}", trim_end(&slash(root))))
    }
}

fn doc_join(base: &str, rel: &str, root: &str) -> String {
    let dir = dir_of(base);
    let nested = if dir.is_empty() {
        rel.to_string()
    } else {
        format!("{dir}/{rel}")
    };
    if is_absolute(&dir) {
        normalize(&nested)
    } else {
        rooted(root, &nested)
    }
}

/// 一条引用 → 候选绝对路径（按优先级）。
fn candidates(
    src: &str,
    base: &str,
    root_relative: bool,
    root: &str,
    prefixes: &[AssetPrefix],
) -> Vec<String> {
    if is_remote(src) {
        return Vec::new();
    }
    let raw = slash(strip_suffix(src));
    if raw.is_empty() {
        return Vec::new();
    }
    let local = decode_percent(&raw);
    if let Some(path) = mapped(&local, prefixes, root) {
        return vec![path];
    }
    if is_absolute(&local) {
        return vec![normalize(&local)];
    }

    let mut out: Vec<String> = Vec::new();
    let escapes = local == ".." || local.starts_with("../");
    if !root_relative {
        out.push(doc_join(base, &local, root));
    }
    if !escapes {
        let via_root = rooted(root, &local);
        if !out.contains(&via_root) {
            out.push(via_root);
        }
    }
    if out.is_empty() {
        out.push(doc_join(base, &local, root));
    }
    out
}

/// 第一个真实存在的候选。`fs::metadata` 比 WebView 的 error 事件快得多，
/// 且不受 `loading="lazy"` 影响——打开时就已经知道该用哪一支。
fn probe(paths: &[String]) -> Option<String> {
    paths
        .iter()
        .find(|path| Path::new(path.as_str()).is_file())
        .cloned()
}

/// 扫描正文里的图片引用，解析并对每条引用验证落点。
///
/// 认三种写法：markdown `![](…)`、obsidian `![[…]]`（图片分支）、以及
/// `@image#` 这种编辑器内联标记。重复引用只探测一次。
pub fn resolve_images(
    text: &str,
    base: &str,
    root: &str,
    prefixes: &[AssetPrefix],
) -> Vec<PreparedImage> {
    let refs = collect_refs(text);
    let mut out = Vec::with_capacity(refs.len());
    for (src, root_relative) in refs {
        let paths = candidates(&src, base, root_relative, root, prefixes);
        if let Some(path) = probe(&paths) {
            out.push(PreparedImage {
                src,
                base: base.to_string(),
                root_relative,
                path,
            });
        }
    }
    out
}

/// 收集图片引用，保序去重。元组第二位标记是否按库根解析（`![[…]]`）。
fn collect_refs(text: &str) -> Vec<(String, bool)> {
    let mut out: Vec<(String, bool)> = Vec::new();
    let bytes = text.as_bytes();
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'!' && bytes.get(index + 1) == Some(&b'[') {
            // ![[ref]]：obsidian 图片，要求第二层方括号
            if bytes.get(index + 2) == Some(&b'[') {
                if let Some(close) = find_bytes(text, index + 3, b"]]") {
                    push_ref(&mut out, &text[index + 3..close], true);
                    index = close + 2;
                    continue;
                }
            } else if let Some(close) = find_bytes(text, index + 2, b"](") {
                if let Some(end) = text[close + 2..].find(')') {
                    push_ref(&mut out, &text[close + 2..close + 2 + end], false);
                    index = close + 2 + end + 1;
                    continue;
                }
            }
        }
        // <img src="…">：原始 HTML 块在预览里是允许的，这里也一起预解析。
        // 中文正文里 index 可能落在多字节字符中间，切片前先确认边界。
        if text.is_char_boundary(index) && text[index..].starts_with("<img") {
            if let Some(tag_end) = text[index..].find('>') {
                let tag = &text[index..index + tag_end];
                if let Some(src) = attr(tag, "src") {
                    push_ref(&mut out, src, false);
                }
                index += tag_end + 1;
                continue;
            }
        }
        index += 1;
    }
    out
}

fn push_ref(out: &mut Vec<(String, bool)>, raw: &str, root_relative: bool) {
    // 带尺寸的 `![[a.png|300]]` / `![alt](x.png "title")` 只取目标部分
    let target = raw.split('|').next().unwrap_or(raw).trim();
    let target = target.split_whitespace().next().unwrap_or(target);
    if target.is_empty() || is_remote(target) {
        return;
    }
    if out
        .iter()
        .any(|(item, flag)| item == target && *flag == root_relative)
    {
        return;
    }
    out.push((target.to_string(), root_relative));
}

fn find_bytes(text: &str, from: usize, needle: &[u8]) -> Option<usize> {
    if from > text.len() {
        return None;
    }
    text.as_bytes()[from..]
        .windows(needle.len())
        .position(|window| window == needle)
        .map(|at| at + from)
}

fn attr<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let lower = tag.to_ascii_lowercase();
    let at = lower.find(name)?;
    let rest = &tag[at + name.len()..];
    let rest = rest.trim_start();
    if !rest.starts_with('=') {
        return None;
    }
    let rest = rest[1..].trim_start();
    let quote = rest.as_bytes().first().copied()?;
    if quote != b'"' && quote != b'\'' {
        return None;
    }
    let end = rest[1..].find(quote as char)?;
    Some(&rest[1..1 + end])
}

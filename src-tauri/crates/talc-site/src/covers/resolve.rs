//! 封面解析：把 frontmatter 里的值或随文约定换算成一个可核对的 `CoverRef`。
//!
//! 规则：
//! - `/x` 是站点根路径，按 `asset_dirs` 的 URL 前缀映射回仓库路径；
//! - `./x`、`../x` 相对文章所在目录；
//! - `http(s)://`、`//` 是图床；`data:` 不支持；
//! - 显式字段优先，其次是随文约定（资源包里的 `cover.*` / `featured.*`）。

use std::path::Path;

use super::config::join_relative;
pub(crate) use super::front::front_value;
use super::image;
use super::{CoverKind, CoverRef, ScanGroup};
use crate::assets::AssetDir;

const IMAGE_EXTS: [&str; 7] = ["jpg", "jpeg", "png", "webp", "avif", "gif", "bmp"];

/// 资源包里按约定自动识别的封面文件名（不含扩展名），按优先级。
const CONVENTION_NAMES: [&str; 4] = ["cover", "featured", "featured-image", "thumbnail"];

/// 站点图标 / 头像 / 占位图这类文件名不是封面候选：它们通常由主题引用，
/// 出现在封面库里只会污染候选与打分。
const ICON_PREFIXES: [&str; 16] = [
    "favicon",
    "apple-touch-icon",
    "android-chrome",
    "mstile",
    "safari-pinned-tab",
    "icon-",
    "icon_",
    "logo",
    "avatar",
    "og-image",
    "og_image",
    "open-graph",
    "social-card",
    "placeholder",
    "loading",
    "spinner",
];

/// 图片是否像一张封面：排除 favicon / 图标 / logo 等命名，以及最大边不足 320px 的小图。
pub(crate) fn is_cover_candidate(name: &str, width: Option<u32>, height: Option<u32>) -> bool {
    let lower = name.to_ascii_lowercase();
    let stem = lower
        .rsplit_once('.')
        .map(|(stem, _)| stem)
        .unwrap_or(&lower);
    if stem == "icon" || ICON_PREFIXES.iter().any(|prefix| lower.starts_with(prefix)) {
        return false;
    }
    if let (Some(w), Some(h)) = (width, height) {
        if w.max(h) < 320 {
            return false;
        }
    }
    true
}

pub(crate) fn is_image_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower
        .rsplit_once('.')
        .map(|(_, ext)| IMAGE_EXTS.contains(&ext))
        .unwrap_or(false)
}

/// 各框架的默认封面字段，按优先级。支持点分路径（Hugo PaperMod 的 `cover.image`）。
pub(crate) fn default_cover_fields(framework: &str) -> &'static [&'static str] {
    match framework {
        "hugo" => &[
            "cover",
            "cover.image",
            "images",
            "image",
            "featuredImage",
            "thumbnail",
        ],
        "hexo" => &["cover", "top_img", "thumbnail", "image"],
        "vitepress" => &["cover", "image", "heroImage"],
        "vuepress" => &["cover", "heroImage", "image"],
        "docusaurus" => &["image", "cover"],
        "astro" => &["heroImage", "cover", "image"],
        _ => &[
            "cover",
            "image",
            "cover_image",
            "featured_image",
            "thumbnail",
            "heroImage",
            "top_img",
        ],
    }
}

/// 框架的「页面」（about / links 等非文章页）是否有封面字段：
/// - Hugo：主题字段（如 PaperMod 的 `cover`）对普通页面同样生效；
/// - Hexo：NexT / Butterfly 的 Page Front-matter 支持 `top_img`；
/// - Docusaurus：docs 页面 front matter 支持 `image`（社交卡片图）；
/// - VitePress / VuePress 只有首页 hero 图，普通页面没有封面字段；
/// - Astro 的内容集合 schema 由主题决定，默认不把页面当封面管理；
/// - 自定义站点默认不纳入，由工作台开关控制。
pub(crate) fn framework_covers_pages(framework: &str) -> bool {
    matches!(framework, "hugo" | "hexo" | "docusaurus")
}

/// 组内配置了封面字段就按组来，否则用框架内置表。
pub(crate) fn resolve_cover_fields(group: &ScanGroup, framework: &str) -> Vec<String> {
    if !group.cover_fields.is_empty() {
        return group.cover_fields.clone();
    }
    default_cover_fields(framework)
        .iter()
        .map(|field| (*field).to_string())
        .collect()
}

/// 图床 URL 的主机名（小写）。不是 http(s) 或协议相对地址时返回 `None`。
pub(crate) fn remote_host(url: &str) -> Option<String> {
    let rest = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
        .or_else(|| url.strip_prefix("//"))?;
    let host = rest.split(['/', '?', '#']).next()?.trim();
    (!host.is_empty()).then(|| host.to_ascii_lowercase())
}

/// 仓库路径 → 站点 URL：按 `asset_dirs` 里最长的目录前缀匹配。
pub(crate) fn url_for_path(path: &str, assets: &[AssetDir]) -> Option<String> {
    let mut best: Option<(&AssetDir, usize)> = None;
    for asset in assets {
        let base = asset.path.trim_end_matches('/');
        let matched = path == base || path.starts_with(&format!("{base}/"));
        if matched && best.map(|(_, len)| base.len() > len).unwrap_or(true) {
            best = Some((asset, base.len()));
        }
    }
    let (asset, len) = best?;
    let rest = path[len..].trim_start_matches('/');
    let prefix = asset.url.trim_end_matches('/');
    Some(match (prefix.is_empty(), rest.is_empty()) {
        (true, true) => "/".to_string(),
        (true, false) => format!("/{rest}"),
        (false, true) => prefix.to_string(),
        (false, false) => format!("{prefix}/{rest}"),
    })
}

pub(crate) fn join_url(prefix: &str, name: &str) -> String {
    let prefix = prefix.trim_end_matches('/');
    if prefix.is_empty() {
        format!("/{name}")
    } else {
        format!("{prefix}/{name}")
    }
}

/// 把封面值换算成仓库相对路径。
fn repo_path(raw: &str, article_dir: &str, assets: &[AssetDir]) -> Option<String> {
    let raw = raw.split(['?', '#']).next().unwrap_or(raw).trim();
    if raw.is_empty() {
        return None;
    }
    if raw.starts_with('/') {
        let mut best: Option<(&AssetDir, usize)> = None;
        for asset in assets {
            let prefix = asset.url.trim_end_matches('/');
            let matched =
                prefix.is_empty() || raw == prefix || raw.starts_with(&format!("{prefix}/"));
            if matched && best.map(|(_, len)| prefix.len() > len).unwrap_or(true) {
                best = Some((asset, prefix.len()));
            }
        }
        let (asset, len) = best?;
        let rest = raw[len..].trim_start_matches('/');
        if rest.is_empty() {
            return None;
        }
        return super::config::normalize_relative(&format!("{}/{}", asset.path, rest));
    }
    join_relative(article_dir, raw)
}

/// 解析一个 frontmatter 封面值。无法识别（空、`data:`、路径越界）返回 `None`。
pub(crate) fn resolve_cover_ref(
    root: &Path,
    article_path: &str,
    raw: &str,
    field: Option<String>,
    assets: &[AssetDir],
) -> Option<CoverRef> {
    let raw = raw.trim();
    if raw.is_empty() || raw.starts_with("data:") {
        return None;
    }
    if remote_host(raw).is_some() {
        return Some(CoverRef {
            kind: CoverKind::Remote,
            raw: raw.to_string(),
            field,
            resolved: raw.to_string(),
            url: Some(raw.to_string()),
            exists: false,
            verified: false,
            bytes: None,
            width: None,
            height: None,
        });
    }
    let article_dir = article_path
        .rsplit_once('/')
        .map(|(dir, _)| dir)
        .unwrap_or("");
    let path = repo_path(raw, article_dir, assets)?;
    let full = root.join(&path);
    let meta = std::fs::metadata(&full).ok().filter(|meta| meta.is_file());
    let exists = meta.is_some();
    let dims = if exists { image::size(&full) } else { None };
    Some(CoverRef {
        kind: CoverKind::Repo,
        raw: raw.to_string(),
        field,
        url: url_for_path(&path, assets),
        resolved: path,
        exists,
        verified: exists,
        bytes: meta.map(|meta| meta.len()),
        width: dims.map(|(width, _)| width),
        height: dims.map(|(_, height)| height),
    })
}

/// 随文约定封面：资源包目录里的 `cover.*` / `featured.*` / 与目录同名的图。
///
/// 只对资源包生效——`index.md` / `README.md` 所在目录，或存在同名子目录的
/// Hexo 文章（`foo.md` + `foo/`）。普通文章同目录的 `cover.jpg` 是邻居的图，不能认。
pub(crate) fn convention_cover(
    root: &Path,
    article_path: &str,
    assets: &[AssetDir],
) -> Option<CoverRef> {
    let (dir, file) = article_path.rsplit_once('/').unwrap_or(("", article_path));
    let stem = file.rsplit_once('.').map(|(name, _)| name).unwrap_or(file);
    let lower = stem.to_ascii_lowercase();
    let is_index = lower == "index" || lower == "readme";
    let bundle_dir = if is_index {
        dir.to_string()
    } else {
        let candidate = if dir.is_empty() {
            stem.to_string()
        } else {
            format!("{dir}/{stem}")
        };
        if !root.join(&candidate).is_dir() {
            return None;
        }
        candidate
    };

    let mut names: Vec<String> = CONVENTION_NAMES
        .iter()
        .map(|name| (*name).to_string())
        .collect();
    if is_index {
        if let Some(folder) = bundle_dir.rsplit('/').next() {
            if !folder.is_empty() {
                names.push(folder.to_string());
            }
        }
    }

    for name in names {
        for ext in IMAGE_EXTS {
            let path = if bundle_dir.is_empty() {
                format!("{name}.{ext}")
            } else {
                format!("{bundle_dir}/{name}.{ext}")
            };
            let full = root.join(&path);
            if !full.is_file() {
                continue;
            }
            let meta = std::fs::metadata(&full).ok();
            let dims = image::size(&full);
            return Some(CoverRef {
                kind: CoverKind::Repo,
                raw: path.clone(),
                field: None,
                url: url_for_path(&path, assets),
                resolved: path,
                exists: true,
                verified: true,
                bytes: meta.map(|meta| meta.len()),
                width: dims.map(|(width, _)| width),
                height: dims.map(|(_, height)| height),
            });
        }
    }
    None
}

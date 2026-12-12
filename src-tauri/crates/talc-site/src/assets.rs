//! 图片落点：静态资源目录按各框架自己的约定找。
//!
//! 插一张本地图片时，文件必须落在站点构建后会拷进产物的地方，否则本地看得见、
//! 上线就是坏图。四个框架四种约定，都写在官方文档里：
//!
//! | 框架 | 目录 | 构建后的 URL |
//! | --- | --- | --- |
//! | Hugo | `static/` | 站点根（`static/images/a.png` → `/images/a.png`） |
//! | Hexo | `source/` | 站点根 |
//! | VitePress | `docs/public/` 或 `public/` | 站点根 |
//! | VuePress | `.vuepress/public/` | 站点根 |
//! | Docusaurus | `static/` | 站点根 |
//! | Astro | `public/` | 站点根 |
//!
//! 正因为它们都被摊平到站点根，正文里一律写**站点根绝对路径**（`/images/a.png`）：
//! 相对路径会随文章所在目录变化，而这些目录不会。
//!
//! 自定义站点没有约定可依，只能扫仓库里像静态目录的位置，把真实存在的排前面。

use std::path::Path;

use serde::Serialize;
use ts_rs::TS;

use crate::profile::detect;

/// 一个候选落点。
#[derive(Debug, Clone, Serialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct AssetDir {
    /// 相对仓库根，`/` 分隔。写盘时按它建目录。
    pub path: String,
    /// 正文里引用的前缀：`/images` 表示 `/images/文件名`；空串表示站点根。
    pub url: String,
    /// 目录现在是否存在。不存在也能选——落盘时按需创建。
    pub exists: bool,
    /// 界面上默认选中的那一个。
    pub recommended: bool,
}

/// 官方目录，第一个是推荐值。`docs/` 与否由 `.vitepress` / `.vuepress`
/// 实际所在的位置决定：同一个框架，把站点放在子目录里的写法很常见。
fn official(root: &Path, framework: &str) -> &'static [(&'static str, &'static str)] {
    match framework {
        "hugo" => &[("static/images", "/images"), ("static", "")],
        "hexo" => &[("source/images", "/images"), ("source", "")],
        "vitepress" if root.join("docs/.vitepress").is_dir() => {
            &[("docs/public/images", "/images"), ("docs/public", "")]
        }
        "vitepress" => &[("public/images", "/images"), ("public", "")],
        "vuepress" if root.join("docs/.vuepress").is_dir() => &[
            ("docs/.vuepress/public/images", "/images"),
            ("docs/.vuepress/public", ""),
        ],
        "vuepress" => &[
            (".vuepress/public/images", "/images"),
            (".vuepress/public", ""),
        ],
        "docusaurus" => &[
            ("static/img", "/img"),
            ("static/images", "/images"),
            ("static", ""),
        ],
        "astro" => &[("public/images", "/images"), ("public", "")],
        _ => &[],
    }
}

/// 自定义站点扫描表。只认构建后会被拷进产物的目录，`src/assets` 这类
/// 需要 `import` 才生效的位置不列——正文里写路径引用不到它。
const SCAN: &[(&str, &str)] = &[
    ("public/images", "/images"),
    ("public", ""),
    ("static/images", "/images"),
    ("static/img", "/img"),
    ("static", ""),
    ("assets/images", "/assets/images"),
    ("assets", "/assets"),
    ("images", "/images"),
    ("content/assets", "/content/assets"),
    ("source/images", "/images"),
    ("docs/public/images", "/images"),
    ("docs/.vuepress/public/images", "/images"),
];

fn push(out: &mut Vec<AssetDir>, root: &Path, path: &str, url: &str) {
    if out.iter().any(|item| item.path == path) {
        return;
    }
    out.push(AssetDir {
        path: path.to_string(),
        url: url.to_string(),
        exists: root.join(path).is_dir(),
        recommended: false,
    });
}

/// 给一个仓库列出可选的图片落点。识别不出站点时按自定义站点处理——
/// 笔记库也会走到这里，它至少能得到一个 `assets`。
pub fn asset_dirs(root: &Path) -> Vec<AssetDir> {
    let framework = detect(root).map(|profile| profile.id).unwrap_or_default();
    let known = official(root, framework);

    let mut out: Vec<AssetDir> = Vec::new();
    if known.is_empty() {
        // 自定义站点：只列真实存在的目录，推荐第一个；一个都没有才退回 `assets`。
        for (path, url) in SCAN {
            if root.join(path).is_dir() {
                push(&mut out, root, path, url);
            }
        }
        if out.is_empty() {
            push(&mut out, root, "assets", "/assets");
        }
    } else {
        for (path, url) in known {
            push(&mut out, root, path, url);
        }
        // 官方列表之外，仓库里已有的静态目录也列出来：用户可能自己改了约定。
        for (path, url) in SCAN {
            if root.join(path).is_dir() {
                push(&mut out, root, path, url);
            }
        }
    }

    if let Some(first) = out.first_mut() {
        first.recommended = true;
    }
    out
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use super::*;

    fn sandbox(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-assets-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn hugo_recommends_static_images() {
        let dir = sandbox("hugo");
        fs::create_dir_all(dir.join("content")).unwrap();
        fs::write(dir.join("hugo.toml"), "baseURL = '/'\n").unwrap();
        fs::create_dir_all(dir.join("static")).unwrap();

        let dirs = asset_dirs(&dir);
        assert_eq!(dirs[0].path, "static/images");
        assert_eq!(dirs[0].url, "/images");
        assert!(dirs[0].recommended);
        assert!(!dirs[0].exists, "目录还没建，落盘时按需创建");
        assert!(dirs.iter().any(|item| item.path == "static" && item.exists));
        assert_eq!(
            dirs.iter().filter(|item| item.recommended).count(),
            1,
            "推荐只能有一个"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn vitepress_follows_the_docs_directory() {
        let dir = sandbox("vitepress");
        fs::create_dir_all(dir.join("docs/.vitepress")).unwrap();
        fs::write(dir.join("docs/.vitepress/config.ts"), "export default {}\n").unwrap();

        let dirs = asset_dirs(&dir);
        assert_eq!(dirs[0].path, "docs/public/images");
        assert_eq!(dirs[0].url, "/images");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn custom_site_scans_existing_dirs() {
        let dir = sandbox("custom");
        fs::create_dir_all(dir.join("posts")).unwrap();
        fs::write(dir.join("posts/a.md"), "# a\n").unwrap();
        fs::create_dir_all(dir.join("public/images")).unwrap();

        let dirs = asset_dirs(&dir);
        assert_eq!(dirs[0].path, "public/images");
        assert!(dirs[0].exists);
        assert!(dirs[0].recommended);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn falls_back_to_assets_when_nothing_matches() {
        let dir = sandbox("empty");
        let dirs = asset_dirs(&dir);
        assert_eq!(dirs.len(), 1);
        assert_eq!(dirs[0].path, "assets");
        assert_eq!(dirs[0].url, "/assets");
        assert!(dirs[0].recommended);
        let _ = fs::remove_dir_all(&dir);
    }
}

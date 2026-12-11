//! 自建站点：没有框架标记，但某个目录里确实是一堆 Markdown。
//!
//! 配置靠根目录的 JSON 认：`site.json`、`config.json` 这类文件没有框架语义，
//! 界面按文件里的顶层键出卡片，按名字能对上通用术语的才带标签。

use std::io::Read;
use std::path::Path;

use super::*;

const CUSTOM_ROOTS: [&str; 8] = [
    "content",
    "posts",
    "articles",
    "blog",
    "docs",
    "src/content",
    "src/posts",
    "source/_posts",
];

/// 工具链清单不是站点配置：改它们只会让构建或包管理器读不懂。
/// 只按文件名排除，不读内容——画像阶段不做解析。
const TOOLING: [&str; 22] = [
    "package.json",
    "package-lock.json",
    "npm-shrinkwrap.json",
    "bower.json",
    "composer.json",
    "composer.lock",
    "manifest.json",
    "deno.json",
    "jsr.json",
    "vercel.json",
    "netlify.json",
    "firebase.json",
    "now.json",
    "components.json",
    "biome.json",
    "renovate.json",
    "lerna.json",
    "nx.json",
    "turbo.json",
    "wrangler.json",
    "angular.json",
    "project.json",
];

/// 一份 JSON 能不能当配置：必须是对象，且别大得离谱。
///
/// 只读开头几十个字节——画像会被很多命令调用，不能为了认一个 JSON
/// 把整份文件读进内存。UTF-8 BOM 之后才是第一个字符。
fn is_json_config(root: &Path, relative: &str) -> bool {
    let path = root.join(relative);
    let Ok(meta) = std::fs::metadata(&path) else {
        return false;
    };
    if meta.len() > 256 * 1024 {
        return false;
    }
    let Ok(mut file) = std::fs::File::open(&path) else {
        return false;
    };
    let mut head = [0u8; 64];
    let Ok(read) = file.read(&mut head) else {
        return false;
    };
    let text = String::from_utf8_lossy(&head[..read]);
    text.trim_start_matches('\u{feff}')
        .trim_start()
        .starts_with('{')
}

fn is_tooling(relative: &str) -> bool {
    let name = relative
        .rsplit('/')
        .next()
        .unwrap_or(relative)
        .to_ascii_lowercase();
    name.starts_with("tsconfig") || TOOLING.contains(&name.as_str())
}

/// 根目录之外，JSON 配置常放的位置。`public/` 是运行时可读的静态配置，
/// `src/config/` 是源码里的配置；`data/` 与 `src/data/` 是数据表，只给代码编辑器。
const JSON_DIRS: [(&str, ConfigRole); 4] = [
    ("public", ConfigRole::Site),
    ("src/config", ConfigRole::Site),
    ("data", ConfigRole::Data),
    ("src/data", ConfigRole::Data),
];

/// `public/` 里什么算配置：名字里带 config / site / theme 之类。
/// 贡献图、搜索索引这类运行期数据不进来——它们不是站点设置。
fn is_config_name(relative: &str) -> bool {
    let stem = relative
        .rsplit('/')
        .next()
        .unwrap_or(relative)
        .split('.')
        .next()
        .unwrap_or(relative)
        .to_ascii_lowercase();
    ["config", "site", "setting", "theme", "blog", "talc", "app"]
        .iter()
        .any(|word| stem.contains(word))
}

/// 根目录里的 JSON 配置。缩进、键序、注释风格都由用户决定，画像只登记路径；
/// 值怎么读、能不能改，留给 `config` 与 `patch` 判断。
fn json_configs(root: &Path) -> Vec<ConfigFile> {
    let mut out: Vec<ConfigFile> = files_in(root, ".", &["json"])
        .into_iter()
        .filter(|path| !is_tooling(path) && is_json_config(root, path))
        .map(|path| cfg(path, ConfigRole::Site, ParseMode::Strict, true))
        .collect();

    for (dir, role) in JSON_DIRS {
        for path in files_in(root, dir, &["json"]) {
            if is_tooling(&path) || !is_json_config(root, &path) {
                continue;
            }
            // `public/` 里混着运行期数据（贡献图、搜索索引）：只收名字像配置的
            if dir == "public" && !is_config_name(&path) {
                continue;
            }
            out.push(cfg(path, role, ParseMode::Strict, true));
        }
    }
    out
}

fn has_markdown(dir: &Path) -> bool {
    fn scan(dir: &Path, depth: usize) -> bool {
        if depth > 2 {
            return false;
        }
        let Ok(entries) = std::fs::read_dir(dir) else {
            return false;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || name == "node_modules" {
                continue;
            }
            if path.is_file() && (name.ends_with(".md") || name.ends_with(".mdx")) {
                return true;
            }
            if path.is_dir() && scan(&path, depth + 1) {
                return true;
            }
        }
        false
    }
    scan(dir, 0)
}

pub(super) fn detect(root: &Path) -> Option<SiteProfile> {
    let found = CUSTOM_ROOTS
        .iter()
        .find(|dir| has_markdown(&root.join(dir)))?;

    Some(SiteProfile {
        id: "custom",
        name: "自定义站点",
        marker: found.to_string(),
        front_matter: "yaml",
        roots: roots(&[(found, RootKind::Mixed)]),
        configs: json_configs(root),
        sections: sections(
            &["index.md"],
            &["index.md"],
            &["title"],
            None,
            None,
            BundleRule::None,
        ),
        taxonomies: taxonomies(&[("categories", false), ("tags", false)]),
        template: None,
    })
}

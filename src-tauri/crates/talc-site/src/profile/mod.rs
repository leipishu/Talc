//! 站点画像。
//!
//! 识别本身很浅（标记文件 + 内容目录）；深的一层是「这个仓库里哪些文件决定行为」：
//! 配置文件清单、目录描述符规则、taxonomies 与内容模板。三者都是声明式的，
//! 加一个框架只需要加一个模块，不动任何调用点。
//!
//! 只记录「文件存在与格式」，不解析内容——解析属于后续的配置字典与写回，
//! 那是另一条路径，不能拖慢打开仓库。

mod astro;
mod custom;
mod docusaurus;
mod hexo;
mod hugo;
mod vitepress;
mod vuepress;

use std::path::Path;

use serde::Serialize;
use ts_rs::TS;

/// 内容根的类型。它决定两件事：文章列表收哪些文件、属性面板给哪套字段。
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum RootKind {
    Blog,
    Docs,
    Pages,
    /// 自建站点：分不清是文章还是页面，两套字段都给。
    Mixed,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ContentRoot {
    /// 相对仓库根，`/` 分隔。
    pub path: String,
    pub kind: RootKind,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum ConfigFormat {
    Yaml,
    Toml,
    Json,
    Ts,
    Js,
}

/// 配置文件在站点里的角色。界面按它分组，写回按它决定要不要给表单。
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum ConfigRole {
    /// 站点主配置：`hugo.toml`、`_config.yml`、`.vitepress/config.ts`。
    Site,
    /// 主题配置：`_config.next.yml`、`themes/<t>/hugo.toml`。
    Theme,
    /// 数据表：`blog/tags.yml`、`data/*.yaml`、`_data/*.yml`。
    Data,
    /// 翻译表：`i18n/*.yaml`。
    I18n,
    /// 侧栏定义：`sidebars.js`。
    Sidebar,
    /// 内容 schema：`content.config.ts`。
    Schema,
}

/// 解析档位。决定「能读多少」与「能不能写」，界面必须如实标注。
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum ParseMode {
    /// YAML / TOML / JSON：可解析，可行级补丁。
    Strict,
    /// JS / TS：只提取字面量，只读。
    Heuristic,
    /// 结构复杂或无法解析：只给路径与「打开原文」。
    ReadOnly,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ConfigFile {
    /// 相对仓库根，`/` 分隔。
    pub path: String,
    pub format: ConfigFormat,
    pub role: ConfigRole,
    pub parse: ParseMode,
    pub writable: bool,
}

/// 目录看起来像文章的家，其实不是。三种框架各有一种形态。
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum BundleRule {
    None,
    /// 有 `index.md` 但没有 `_index.md`：Hugo 的 leaf bundle，是文章不是分节。
    LeafIndex,
    /// 同目录里有同名 `.md`：Hexo `post_asset_folder` 的资源目录。
    SiblingStem,
    /// 只有一个索引页的目录会退化成链接：Docusaurus 的分类约定。
    SingleIndex,
}

/// 目录描述符的命名与字段映射。四个框架四种形态，靠这张表统一。
#[derive(Debug, Clone, Serialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct SectionRules {
    /// 目录描述符候选文件名，按优先级。Hugo `_index.md`、Docusaurus `_category_.yml`。
    pub descriptor_names: Vec<String>,
    /// 目录自身的索引页。与描述符同名时以描述符为准。
    pub index_names: Vec<String>,
    /// 标题字段，按优先级取第一个非空。
    pub title_keys: Vec<String>,
    /// 排序字段：Hugo `weight`、Docusaurus `position`。
    pub order_key: Option<String>,
    /// 目录级默认值字段：Hugo `cascade`。
    pub defaults_key: Option<String>,
    pub bundle: BundleRule,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct Taxonomy {
    /// front-matter 里的键，如 `tags`。
    pub key: String,
    /// Hexo 的 `categories` 是层级，其余平级。
    pub hierarchical: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct SiteProfile {
    pub id: &'static str,
    pub name: &'static str,
    /// 让识别成立的那个文件，显示在侧栏。
    pub marker: String,
    /// `yaml`、`toml`、`json` 或 `none`。
    pub front_matter: &'static str,
    pub roots: Vec<ContentRoot>,
    pub configs: Vec<ConfigFile>,
    pub sections: SectionRules,
    pub taxonomies: Vec<Taxonomy>,
    /// 内容模板：Hugo `archetypes/default.md`、Hexo `scaffolds/post.md`。
    pub template: Option<String>,
}

pub(super) fn found(root: &Path, names: &[&str]) -> Option<String> {
    names
        .iter()
        .find(|name| root.join(name).exists())
        .map(|name| (*name).to_string())
}

pub(super) fn all_present(root: &Path, names: &[&str]) -> bool {
    names.iter().all(|name| root.join(name).exists())
}

pub(super) fn exists(root: &Path, relative: &str) -> bool {
    root.join(relative).exists()
}

/// 拼子目录：`base` 为 `.` 时不要留下 `./` 前缀——它会被写进相对路径，
/// 界面上显示成 `./.vitepress/config/nav.ts`，与画像里别处的写法也不一致。
pub(super) fn under(base: &str, sub: &str) -> String {
    if base == "." {
        sub.to_string()
    } else {
        format!("{base}/{sub}")
    }
}

pub(super) fn format_of(path: &str) -> ConfigFormat {
    let lower = path.to_ascii_lowercase();
    if lower.ends_with(".toml") {
        ConfigFormat::Toml
    } else if lower.ends_with(".json") {
        ConfigFormat::Json
    } else if lower.ends_with(".ts") || lower.ends_with(".mts") {
        ConfigFormat::Ts
    } else if lower.ends_with(".js") || lower.ends_with(".mjs") {
        ConfigFormat::Js
    } else {
        ConfigFormat::Yaml
    }
}

pub(super) fn cfg(
    path: impl Into<String>,
    role: ConfigRole,
    parse: ParseMode,
    writable: bool,
) -> ConfigFile {
    let path = path.into();
    let format = format_of(&path);
    ConfigFile {
        path,
        format,
        role,
        parse,
        writable,
    }
}

/// 直接子文件，按名称排序，返回相对路径。目录不存在时给空表。
pub(super) fn files_in(root: &Path, dir: &str, exts: &[&str]) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(root.join(dir)) else {
        return Vec::new();
    };
    let mut out: Vec<String> = entries
        .flatten()
        .filter(|entry| {
            entry
                .file_type()
                .map(|kind| kind.is_file())
                .unwrap_or(false)
        })
        .filter_map(|entry| entry.file_name().to_str().map(|name| name.to_string()))
        .filter(|name| !name.starts_with('.'))
        .filter(|name| {
            let lower = name.to_ascii_lowercase();
            exts.iter().any(|ext| lower.ends_with(&format!(".{ext}")))
        })
        .map(|name| {
            if dir == "." {
                name
            } else {
                format!("{dir}/{name}")
            }
        })
        .collect();
    out.sort();
    out
}

/// 直接子目录名，按名称排序。
pub(crate) fn dirs_in(root: &Path, dir: &str) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(root.join(dir)) else {
        return Vec::new();
    };
    let mut out: Vec<String> = entries
        .flatten()
        .filter(|entry| entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false))
        .filter_map(|entry| entry.file_name().to_str().map(|name| name.to_string()))
        .filter(|name| !name.starts_with('.'))
        .collect();
    out.sort();
    out
}

/// 目录里第一个匹配的文件，用来找模板（`archetypes/default.md` 之类）。
pub(super) fn first_file(root: &Path, dir: &str, names: &[&str]) -> Option<String> {
    names
        .iter()
        .map(|name| format!("{dir}/{name}"))
        .find(|relative| exists(root, relative))
        .or_else(|| files_in(root, dir, &["md"]).into_iter().next())
}

pub(super) fn roots(list: &[(&str, RootKind)]) -> Vec<ContentRoot> {
    list.iter()
        .map(|(path, kind)| ContentRoot {
            path: (*path).to_string(),
            kind: *kind,
        })
        .collect()
}

pub(super) fn sections(
    descriptors: &[&str],
    indexes: &[&str],
    titles: &[&str],
    order: Option<&str>,
    defaults: Option<&str>,
    bundle: BundleRule,
) -> SectionRules {
    SectionRules {
        descriptor_names: descriptors.iter().map(|name| (*name).to_string()).collect(),
        index_names: indexes.iter().map(|name| (*name).to_string()).collect(),
        title_keys: titles.iter().map(|name| (*name).to_string()).collect(),
        order_key: order.map(|name| name.to_string()),
        defaults_key: defaults.map(|name| name.to_string()),
        bundle,
    }
}

pub(super) fn taxonomies(list: &[(&str, bool)]) -> Vec<Taxonomy> {
    list.iter()
        .map(|(key, hierarchical)| Taxonomy {
            key: (*key).to_string(),
            hierarchical: *hierarchical,
        })
        .collect()
}

/// 按优先级尝试每个探测器，返回第一个命中。
pub fn detect(root: &Path) -> Option<SiteProfile> {
    vitepress::detect(root)
        .or_else(|| astro::detect(root))
        .or_else(|| hugo::detect(root))
        .or_else(|| hexo::detect(root))
        .or_else(|| vuepress::detect(root))
        .or_else(|| docusaurus::detect(root))
        .or_else(|| custom::detect(root))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

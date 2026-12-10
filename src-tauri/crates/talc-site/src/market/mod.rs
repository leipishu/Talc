//! 主题市场：随应用发布的一份索引 + 用 git 装。
//!
//! 索引是打包进二进制的 JSON（`data/themes.json`），不是 GitHub 搜索：
//! 未鉴权只有 60 次/小时，结果还可能是「三个文件的半成品」。市场要的是
//! 「点了能装、装完能看」，所以每条都人工核对过，宁可少。
//!
//! 安装只做 git 克隆：不跑 postinstall，不碰用户已有文件，失败就删掉本次新建的目录。

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

use std::path::Path;
use std::process::Command;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::patch::patch_config;
use crate::profile::detect;

const INDEX: &str = include_str!("../../data/themes.json");

#[derive(Debug, Deserialize)]
struct Index {
    version: u32,
    updated: String,
    themes: Vec<Entry>,
}

#[derive(Debug, Deserialize)]
struct Entry {
    id: String,
    name: String,
    framework: String,
    repo: String,
    demo: Option<String>,
    license: String,
    summary: String,
    summary_en: String,
    target: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct MarketTheme {
    pub id: String,
    pub name: String,
    pub framework: String,
    pub repo: String,
    pub demo: Option<String>,
    pub license: String,
    /// 中文摘要与英文摘要各一份：市场条目是数据，不塞进 i18n 词典。
    pub summary: String,
    pub summary_en: String,
    /// 克隆到哪个目录，相对仓库根。
    pub target: String,
    /// 这个目录已经存在（装过或手动放进去的）。
    pub installed: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct InstallResult {
    pub applied: bool,
    /// 失败原因码：`exists` / `clone_failed` / `no_git` / `unknown`。
    pub reason: Option<String>,
}

impl InstallResult {
    pub(crate) fn refused(reason: &str) -> Self {
        Self {
            applied: false,
            reason: Some(reason.to_string()),
        }
    }
}

fn index() -> Option<Index> {
    serde_json::from_str::<Index>(INDEX).ok()
}

/// 索引的版本与更新日期，界面上要显示「索引更新于 X」。
pub fn market_meta() -> (u32, String) {
    index()
        .map(|item| (item.version, item.updated))
        .unwrap_or((0, String::new()))
}

/// 当前站点框架可用的市场条目。VitePress / VuePress 的主题是代码，不进市场。
pub fn market_themes(root: &Path) -> Vec<MarketTheme> {
    let Some(profile) = detect(root) else {
        return Vec::new();
    };
    if !matches!(profile.id, "hugo" | "hexo") {
        return Vec::new();
    }
    let Some(index) = index() else {
        return Vec::new();
    };

    index
        .themes
        .into_iter()
        .filter(|item| item.framework == profile.id)
        .map(|item| MarketTheme {
            installed: root.join(&item.target).is_dir(),
            id: item.id,
            name: item.name,
            framework: item.framework,
            repo: item.repo,
            demo: item.demo,
            license: item.license,
            summary: item.summary,
            summary_en: item.summary_en,
            target: item.target,
        })
        .collect()
}

fn git_available() -> bool {
    Command::new("git")
        .arg("--version")
        .output()
        .map(|out| out.status.success())
        .unwrap_or(false)
}

/// 装一个主题：`git clone --depth 1`，成功后把配置里的 `theme:` 指过去。
///
/// 失败分两种：目录已存在（不动它）、克隆失败（删掉半成品）。
pub fn install_theme(root: &Path, id: &str) -> InstallResult {
    let Some(profile) = detect(root) else {
        return InstallResult::refused("unknown");
    };
    let Some(entry) = market_themes(root).into_iter().find(|item| item.id == id) else {
        return InstallResult::refused("unknown");
    };
    if entry.installed {
        return InstallResult::refused("exists");
    }
    if !git_available() {
        return InstallResult::refused("no_git");
    }

    let target = root.join(&entry.target);
    if let Some(parent) = target.parent() {
        if std::fs::create_dir_all(parent).is_err() {
            return InstallResult::refused("clone_failed");
        }
    }

    let cloned = Command::new("git")
        .args(["clone", "--depth", "1", &entry.repo])
        .arg(&target)
        .output();

    let ok = cloned.map(|out| out.status.success()).unwrap_or(false);
    if !ok {
        // 半成品不能留：下一次安装会撞「目录已存在」
        let _ = std::fs::remove_dir_all(&target);
        return InstallResult::refused("clone_failed");
    }

    // 目录名才是 `theme:` 要写的值：`themes/hugo-theme-stack` → `hugo-theme-stack`
    let name = entry
        .target
        .rsplit('/')
        .next()
        .unwrap_or(entry.target.as_str())
        .to_string();
    let Some(site) = profile
        .configs
        .iter()
        .find(|item| item.role == crate::profile::ConfigRole::Site && item.writable)
    else {
        return InstallResult::refused("unknown");
    };

    let _ = patch_config(root, &site.path, "theme", &name);
    InstallResult {
        applied: true,
        reason: None,
    }
}

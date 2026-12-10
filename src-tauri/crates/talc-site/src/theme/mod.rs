//! 主题：发现、切换、删除。
//!
//! 主题在六个框架里有三种形态：
//! - **目录**（Hugo、Hexo）：`themes/<name>/`，可以装、换、删；
//! - **npm 依赖**（Docusaurus、Astro）：只能装与换，删了构建会直接失败；
//! - **代码**（VitePress、VuePress）：`.vitepress/theme/` 就是项目源码，不进市场。
//!
//! 这一层只回答「现在有什么、哪个在用」，装与更新属于市场那一期。

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;
use talc_core::{codes, AppError, Result};
use ts_rs::TS;

use crate::config::value_at;
use crate::market::InstallResult;
use crate::patch::{patch_config, PatchResult};
use crate::profile::{detect, dirs_in, ConfigRole};

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum ThemeSource {
    /// `themes/<name>/`：可以删（移进回收站）。
    Folder,
    /// npm 依赖：删了构建会失败，只能换。
    Npm,
    /// 项目内的主题代码：不进市场。
    Code,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ThemeInfo {
    /// 目录名或包名。切换时写进配置的就是它。
    pub name: String,
    /// 相对仓库根，`/` 分隔。
    pub path: String,
    pub source: ThemeSource,
    pub current: bool,
    pub license: Option<String>,
    pub removable: bool,
    /// 目录看着像个完整的主题。装到一半被中断（关掉应用、断网）时为 false：
    /// 这种目录不该显示成「已安装」，也不该能启用。
    pub ready: bool,
    /// 额外说明的 i18n 键：`theme.noteCode` 之类。没有就是 `None`。
    pub note: Option<String>,
}

fn read(root: &Path, relative: &str) -> Option<String> {
    std::fs::read_to_string(root.join(relative)).ok()
}

/// 主题自报的许可证：Hugo 在 `theme.toml`，Hexo 在 `package.json`。
fn license_of(root: &Path, dir: &str) -> Option<String> {
    ["theme.toml", "package.json"].iter().find_map(|name| {
        read(root, &format!("{dir}/{name}")).and_then(|text| value_at(&text, "license"))
    })
}

/// 目录里有没有主题该有的东西。
///
/// 判据取各框架的入口文件，外加 `layouts/`：Hugo 主题可以没有 `theme.toml`，
/// 但一定有 `layouts`；Hexo 主题一定有 `_config.yml`。
fn ready_theme(root: &Path, dir: &str) -> bool {
    let base = root.join(dir);
    [
        "theme.toml",
        "hugo.toml",
        "package.json",
        "_config.yml",
        "config.yml",
    ]
    .iter()
    .any(|name| base.join(name).is_file())
        || base.join("layouts").is_dir()
}

/// 配置里当前启用的主题名。
fn current_theme(root: &Path) -> Option<String> {
    let profile = detect(root)?;
    let site = profile
        .configs
        .iter()
        .find(|item| item.role == ConfigRole::Site)?;
    let text = read(root, &site.path)?;
    value_at(&text, "theme")
}

/// `package.json` 里以某个前缀开头的依赖。
fn npm_themes(root: &Path, prefixes: &[&str]) -> Vec<(String, String)> {
    let Some(text) = read(root, "package.json") else {
        return Vec::new();
    };
    let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) else {
        return Vec::new();
    };
    let Some(deps) = value.get("dependencies").and_then(|item| item.as_object()) else {
        return Vec::new();
    };

    deps.iter()
        .filter(|(name, _)| prefixes.iter().any(|prefix| name.starts_with(prefix)))
        .map(|(name, version)| (name.clone(), version.as_str().unwrap_or("").to_string()))
        .collect()
}

fn license_of_package(root: &Path, name: &str) -> Option<String> {
    read(root, &format!("node_modules/{name}/package.json"))
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|value| {
            value
                .get("license")
                .and_then(|item| item.as_str())
                .map(|item| item.to_string())
        })
}

/// 站点里能看到的全部主题。`current` 由配置决定，不由目录决定。
pub fn list_themes(root: &Path) -> Vec<ThemeInfo> {
    let Some(profile) = detect(root) else {
        return Vec::new();
    };
    let current = current_theme(root);

    let mut out: Vec<ThemeInfo> = dirs_in(root, "themes")
        .into_iter()
        .map(|name| {
            let path = format!("themes/{name}");
            ThemeInfo {
                current: current.as_deref() == Some(name.as_str()),
                license: license_of(root, &path),
                ready: ready_theme(root, &path),
                path,
                source: ThemeSource::Folder,
                removable: true,
                note: None,
                name,
            }
        })
        .collect();

    let prefixes: &[&str] = match profile.id {
        "docusaurus" => &["docusaurus-theme-", "@docusaurus/theme-"],
        "astro" => &["astro-theme-", "@astrojs/"],
        _ => &[],
    };
    for (name, _version) in npm_themes(root, prefixes) {
        out.push(ThemeInfo {
            current: current.as_deref() == Some(name.as_str()),
            license: license_of_package(root, &name),
            path: format!("node_modules/{name}"),
            source: ThemeSource::Npm,
            removable: false,
            ready: true,
            note: Some("theme.noteNpm".to_string()),
            name,
        });
    }

    // 代码型主题：只提示，不列条目
    let base = profile
        .roots
        .first()
        .map(|item| item.path.clone())
        .unwrap_or_else(|| ".".to_string());
    let code_dir = match profile.id {
        "vitepress" => Some(format!("{base}/.vitepress/theme")),
        "vuepress" => Some(format!("{base}/.vuepress/theme")),
        _ => None,
    };
    if let Some(dir) = code_dir {
        if root.join(&dir).is_dir() {
            out.push(ThemeInfo {
                name: "theme".to_string(),
                path: dir,
                source: ThemeSource::Code,
                current: true,
                license: None,
                removable: false,
                ready: true,
                note: Some("theme.noteCode".to_string()),
            });
        }
    }

    out
}

/// 换主题：写一行配置。名字必须是列表里有的，避免写进一个不存在的主题。
pub fn switch_theme(root: &Path, name: &str) -> Result<PatchResult> {
    if !list_themes(root).iter().any(|item| item.name == name) {
        return Ok(PatchResult::refused("not_found"));
    }
    let Some(profile) = detect(root) else {
        return Ok(PatchResult::refused("unknown_file"));
    };
    let Some(site) = profile
        .configs
        .iter()
        .find(|item| item.role == ConfigRole::Site && item.writable)
    else {
        return Ok(PatchResult::refused("read_only"));
    };

    patch_config(root, &site.path, "theme", name)
}

/// 删除前把目标路径交出来：真正移进回收站由命令层做，
/// 复用 `talc-vault` 的那一套（它还要写 original 索引，不能有第二份实现）。
pub fn remove_target(root: &Path, name: &str) -> Result<PathBuf> {
    let Some(theme) = list_themes(root)
        .into_iter()
        .find(|item| item.removable && item.name.eq_ignore_ascii_case(name))
    else {
        return Err(AppError::new(codes::FILE_NOT_FOUND, name.to_string()));
    };
    Ok(root.join(theme.path))
}

/// 更新一个 git 克隆来的主题。
///
/// 只做 `--ff-only`：本地改过（用户常直接改主题模板）就失败，不覆盖。
pub fn update_theme(root: &Path, name: &str) -> Result<InstallResult> {
    let Some(theme) = list_themes(root)
        .into_iter()
        .find(|item| item.name == name && item.source == ThemeSource::Folder)
    else {
        return Ok(InstallResult::refused("unknown"));
    };

    let dir = root.join(&theme.path);
    if !dir.join(".git").exists() {
        return Ok(InstallResult::refused("not_git"));
    }

    let updated = Command::new("git")
        .arg("-C")
        .arg(&dir)
        .args(["pull", "--ff-only"])
        .output()
        .map(|out| out.status.success())
        .unwrap_or(false);

    Ok(InstallResult {
        applied: updated,
        reason: (!updated).then(|| "update_failed".to_string()),
        job: None,
    })
}

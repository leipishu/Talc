//! 主题安装：把一个 GitHub 仓库克隆到 `themes/<name>`，再把 `theme:` 指过去。
//!
//! **这里不存任何主题清单。** 主题从哪来由前端去问 GitHub（`api.github.com` 的
//! 仓库搜索），这一层只负责「装」，并对来源做形状校验——`repo` 与 `target` 来自
//! 网络，不能让一条坏数据把克隆目标指到仓库外面去。

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

use std::path::Path;
use std::process::Command;

use serde::Serialize;
use ts_rs::TS;

use crate::patch::patch_config;
use crate::profile::detect;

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

fn safe_segment(text: &str) -> bool {
    !text.is_empty()
        && text
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.'))
}

/// 只接受 `https://github.com/<owner>/<repo>`。
pub fn safe_repo(repo: &str) -> bool {
    let Some(rest) = repo.strip_prefix("https://github.com/") else {
        return false;
    };
    let parts: Vec<&str> = rest.split('/').collect();
    parts.len() == 2 && parts.iter().all(|part| safe_segment(part))
}

/// 只接受 `themes/<name>`：一层目录、不含 `..`，不会跑出仓库。
pub fn safe_target(target: &str) -> bool {
    let Some(name) = target.strip_prefix("themes/") else {
        return false;
    };
    !name.contains('/') && safe_segment(name)
}

fn git_available() -> bool {
    Command::new("git")
        .arg("--version")
        .output()
        .map(|out| out.status.success())
        .unwrap_or(false)
}

/// 装一个主题：`git clone --depth 1`，成功后把配置里的 `theme:` 指过去。
pub fn install_from(root: &Path, repo: &str, target: &str) -> InstallResult {
    let Some(profile) = detect(root) else {
        return InstallResult::refused("unknown");
    };
    if !safe_repo(repo) || !safe_target(target) {
        return InstallResult::refused("unknown");
    }
    let target_path = root.join(target);
    if target_path.is_dir() {
        return InstallResult::refused("exists");
    }
    if !git_available() {
        return InstallResult::refused("no_git");
    }

    if let Some(parent) = target_path.parent() {
        if std::fs::create_dir_all(parent).is_err() {
            return InstallResult::refused("clone_failed");
        }
    }

    let cloned = Command::new("git")
        .args(["clone", "--depth", "1", repo])
        .arg(&target_path)
        .output();
    let ok = cloned.map(|out| out.status.success()).unwrap_or(false);
    if !ok {
        // 半成品不能留：下一次安装会撞「目录已存在」
        let _ = std::fs::remove_dir_all(&target_path);
        return InstallResult::refused("clone_failed");
    }

    // 目录名才是 `theme:` 要写的值：`themes/hugo-theme-stack` → `hugo-theme-stack`
    let name = target.rsplit('/').next().unwrap_or(target).to_string();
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

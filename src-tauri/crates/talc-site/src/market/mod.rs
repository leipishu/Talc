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
    /// 已开始（克隆在后台跑）或已完成。
    pub applied: bool,
    /// 失败原因码：`exists` / `no_git` / `unknown`。
    pub reason: Option<String>,
    /// 后台任务 id；有它说明克隆正在进行，结果看 `theme://install` 事件。
    pub job: Option<u32>,
}

impl InstallResult {
    pub(crate) fn refused(reason: &str) -> Self {
        Self {
            applied: false,
            reason: Some(reason.to_string()),
            job: None,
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

/// 机器上有没有 git。没有的话安装按钮不该假装能用。
pub fn git_available() -> bool {
    Command::new("git")
        .arg("--version")
        .output()
        .map(|out| out.status.success())
        .unwrap_or(false)
}

/// 装之前的所有检查。`Some` 表示拒绝，克隆根本不该开始。
///
/// 与「跑 git」分开：命令层要先把任务丢到后台，再让 `talc-job` 去执行，
/// 这一层只回答「能不能装、装到哪」。
pub fn check_install(root: &Path, repo: &str, target: &str) -> Option<InstallResult> {
    detect(root)?;
    if !safe_repo(repo) || !safe_target(target) {
        return Some(InstallResult::refused("unknown"));
    }
    if root.join(target).is_dir() {
        // 完整主题不覆盖；装到一半的（关应用、断网）清掉重来，
        // 否则用户会卡在「目录已存在」又删不掉。
        let complete = crate::theme::list_themes(root)
            .iter()
            .any(|item| item.path == target && item.ready);
        if complete {
            return Some(InstallResult::refused("exists"));
        }
        let _ = std::fs::remove_dir_all(root.join(target));
    }
    if !git_available() {
        return Some(InstallResult::refused("no_git"));
    }

    let dir = root.join(target);
    if let Some(parent) = dir.parent() {
        if std::fs::create_dir_all(parent).is_err() {
            return Some(InstallResult::refused("unknown"));
        }
    }
    None
}

/// 克隆成功之后：把配置里的 `theme:` 指过去。
pub fn finish_install(root: &Path, target: &str) -> InstallResult {
    let Some(profile) = detect(root) else {
        return InstallResult::refused("unknown");
    };
    let Some(site) = profile
        .configs
        .iter()
        .find(|item| item.role == crate::profile::ConfigRole::Site && item.writable)
    else {
        return InstallResult::refused("unknown");
    };

    // 目录名才是 `theme:` 要写的值：`themes/hugo-theme-stack` → `hugo-theme-stack`
    let name = target.rsplit('/').next().unwrap_or(target).to_string();
    let _ = patch_config(root, &site.path, "theme", &name);
    InstallResult {
        applied: true,
        reason: None,
        job: None,
    }
}

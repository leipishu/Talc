//! 开发服务器：这个站点该跑哪条命令。
//!
//! 只回答「跑什么」，不负责启动——进程、管道、端口在 `talc-dev` 里。
//! 分开的理由：换一个框架只改这里，进程管理一行都不用动。

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

use std::path::Path;

use serde::Serialize;
use ts_rs::TS;

use crate::profile::detect;

#[derive(Debug, Clone, Serialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct DevCommand {
    pub program: String,
    pub args: Vec<String>,
    /// 默认端口。实际端口以服务器打印的 URL 为准（被占时会自动换）。
    pub port: u16,
}

fn json_of(root: &Path, name: &str) -> Option<serde_json::Value> {
    let text = std::fs::read_to_string(root.join(name)).ok()?;
    serde_json::from_str(&text).ok()
}

/// 用哪个包管理器：看锁文件，不看猜测。
fn package_manager(root: &Path) -> &'static str {
    if root.join("pnpm-lock.yaml").is_file() {
        "pnpm"
    } else if root.join("yarn.lock").is_file() {
        "yarn"
    } else {
        "npm"
    }
}

/// 从 `package.json` 的 scripts 里按偏好挑第一个存在的。
fn script_for(root: &Path, prefs: &[&str]) -> Option<String> {
    let value = json_of(root, "package.json")?;
    let scripts = value.get("scripts")?.as_object()?;
    prefs
        .iter()
        .find(|name| scripts.contains_key(**name))
        .map(|name| (*name).to_string())
}

fn default_port(id: &str) -> u16 {
    match id {
        "vitepress" => 5173,
        "vuepress" => 8080,
        "docusaurus" => 3000,
        "astro" => 4321,
        "hexo" => 4000,
        _ => 1313,
    }
}

/// Windows 上 `npm` / `npx` / `pnpm` / `hexo` 都是 `.cmd`，
/// `Command::new` 直接起不来，必须经过命令行解释器。其它平台原样返回。
fn shell(program: &str, args: Vec<String>) -> (String, Vec<String>) {
    #[cfg(windows)]
    {
        let mut all = vec!["/C".to_string(), program.to_string()];
        all.extend(args);
        ("cmd".to_string(), all)
    }
    #[cfg(not(windows))]
    {
        (program.to_string(), args)
    }
}

/// 当前站点的开发命令。识别不出框架、也没有可用脚本时给 `None`。
pub fn dev_command(root: &Path) -> Option<DevCommand> {
    let profile = detect(root)?;

    // 两个框架有原生服务器命令，不必经过 package.json
    if profile.id == "hugo" {
        return Some(DevCommand {
            program: "hugo".to_string(),
            args: vec![
                "server".to_string(),
                "-D".to_string(),
                "--port".to_string(),
                "1313".to_string(),
            ],
            port: 1313,
        });
    }
    if profile.id == "hexo" {
        // 本地装了 hexo 就走 npx（`--no-install`，不偷偷下载），否则用全局命令
        let local = root.join("node_modules/.bin/hexo").exists()
            || root.join("node_modules/hexo/bin/hexo").exists();
        let (program, mut args) = if local {
            shell("npx", vec!["--no-install".to_string(), "hexo".to_string()])
        } else {
            shell("hexo", Vec::new())
        };
        args.extend(["server".to_string(), "-p".to_string(), "4000".to_string()]);
        return Some(DevCommand {
            program,
            args,
            port: 4000,
        });
    }

    let script = script_for(root, &["dev", "docs:dev", "start", "develop", "serve"])?;
    let (program, args) = shell(package_manager(root), vec!["run".to_string(), script]);
    Some(DevCommand {
        program,
        args,
        port: default_port(profile.id),
    })
}

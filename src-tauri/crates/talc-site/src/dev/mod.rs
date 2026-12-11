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
    /// 真正要装的那个命令（`program` 在 Windows 上常是 `cmd` 包装）。
    /// 界面上"没找到 xxx"说的就是它。
    pub tool: String,
    /// `tool` 在 PATH 里吗。不在就别让「启动」假装能按——点了也只会
    /// 得到一句 `program not found`。PATH 是进程启动时取的，新装完要重启应用。
    pub available: bool,
    /// 有 `package.json` 但还没装依赖。真的时候 `npm run dev` 一定失败，
    /// 日志里只有一句"不是内部或外部命令"——那是最难自己猜出来的失败。
    pub needs_install: bool,
}

/// PATH 里有没有这个程序。
///
/// Windows 上要按 `PATHEXT` 试后缀：`hugo.exe`、`hexo.cmd`、`pnpm.cmd` 都算，
/// 而 `Command::new("hexo")` 只会找 `.exe`——这正是"装了却启动失败"的老坑。
fn tool_available(name: &str) -> bool {
    if name.trim().is_empty() {
        return false;
    }
    let Ok(path) = std::env::var("PATH") else {
        return false;
    };

    let extensions: Vec<String> = if cfg!(windows) {
        let raw = std::env::var("PATHEXT").unwrap_or_else(|_| ".EXE;.CMD;.BAT;.COM".to_string());
        let mut list: Vec<String> = raw
            .split(';')
            .map(|item| item.trim().to_ascii_lowercase())
            .filter(|item| !item.is_empty())
            .collect();
        list.push(String::new()); // 也允许不带后缀的二进制
        list
    } else {
        vec![String::new()]
    };

    std::env::split_paths(&path).any(|dir| {
        extensions.iter().any(|extension| {
            let file = if extension.is_empty() {
                dir.join(name)
            } else {
                dir.join(format!("{name}{extension}"))
            };
            file.is_file()
        })
    })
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
            tool: "hugo".to_string(),
            available: tool_available("hugo"),
            needs_install: needs_install(root),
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
        let tool = if local { "npx" } else { "hexo" };
        return Some(DevCommand {
            program,
            args,
            port: 4000,
            tool: tool.to_string(),
            available: tool_available(tool),
            needs_install: needs_install(root),
        });
    }

    let script = script_for(root, &["dev", "docs:dev", "start", "develop", "serve"])?;
    let manager = package_manager(root);
    let (program, args) = shell(manager, vec!["run".to_string(), script]);
    Some(DevCommand {
        program,
        args,
        port: default_port(profile.id),
        tool: manager.to_string(),
        available: tool_available(manager),
        needs_install: needs_install(root),
    })
}

/// 有 `package.json`、却没有 `node_modules`：依赖还没装。
///
/// 这个判断故意只看文件系统，不问包管理器：`npm run dev` 找的是
/// `node_modules/.bin/<bin>`，目录不在就必然失败，与用哪个 manager 无关。
pub fn needs_install(root: &Path) -> bool {
    root.join("package.json").is_file() && !root.join("node_modules").is_dir()
}

/// 装依赖要跑的命令。没有 `package.json` 的站点（Hugo）返回 `None`。
///
/// 走 `shell`：Windows 上 `npm` 是 `.cmd`，`Command::new("npm")` 找不到它。
pub fn install_command(root: &Path) -> Option<DevCommand> {
    if !root.join("package.json").is_file() {
        return None;
    }
    let manager = package_manager(root);
    let (program, args) = shell(manager, vec!["install".to_string()]);
    Some(DevCommand {
        program,
        args,
        port: 0,
        tool: manager.to_string(),
        available: tool_available(manager),
        needs_install: needs_install(root),
    })
}

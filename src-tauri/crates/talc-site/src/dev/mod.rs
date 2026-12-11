//! 开发服务器：这个站点该跑哪条命令。
//!
//! 只回答「跑什么」，不负责启动——进程、管道、端口在 `talc-dev` 里。
//! 分开的理由：换一个框架只改这里，进程管理一行都不用动。

mod scripts;

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

pub use scripts::{script_command, site_scripts, ScriptKind, SiteScript};

use std::path::Path;

use serde::Serialize;
use ts_rs::TS;

use crate::profile::detect;

#[derive(Debug, Clone, Serialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct DevCommand {
    /// 给人看的命令行（`npm run dev`、`hugo server -D`）。Windows 上真正起的是
    /// 一层命令解释器包装，那串东西不该出现在界面上。
    pub display: String,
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
pub(super) fn tool_available(name: &str) -> bool {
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

pub(super) fn json_of(root: &Path, name: &str) -> Option<serde_json::Value> {
    let text = std::fs::read_to_string(root.join(name)).ok()?;
    serde_json::from_str(&text).ok()
}

/// 包管理器名归一化：`pnpm@9.1.0` → `pnpm`。
fn manager_name(raw: &str) -> Option<&'static str> {
    let name = raw
        .split('@')
        .next()
        .unwrap_or(raw)
        .trim()
        .to_ascii_lowercase();
    match name.as_str() {
        "pnpm" => Some("pnpm"),
        "yarn" => Some("yarn"),
        "bun" => Some("bun"),
        "npm" => Some("npm"),
        _ => None,
    }
}

/// 用哪个包管理器。三档依据，越靠前越权威：
///
/// 1. `package.json` 的 `packageManager` 字段——corepack 的正式声明；
/// 2. 锁文件——实际装过东西的证据（`bun.lockb`、`bun.lock` 都算）；
/// 3. 都没有就用 npm。
///
/// 不看"机器上装了什么"：一个用 pnpm 的仓库在只有 npm 的机器上，仍然该按
/// pnpm 的锁文件走，而不是悄悄换一个管理器生成第二份锁文件。
pub(super) fn package_manager(root: &Path) -> &'static str {
    if let Some(declared) = json_of(root, "package.json")
        .and_then(|value| value.get("packageManager")?.as_str().map(str::to_string))
        .and_then(|raw| manager_name(&raw))
    {
        return declared;
    }

    for (file, name) in [
        ("pnpm-lock.yaml", "pnpm"),
        ("bun.lockb", "bun"),
        ("bun.lock", "bun"),
        ("yarn.lock", "yarn"),
        ("package-lock.json", "npm"),
    ] {
        if root.join(file).is_file() {
            return name;
        }
    }
    "npm"
}

/// Deno 站点的任务表。`deno.json` / `deno.jsonc` 里的 `tasks` 就是它的 scripts。
///
/// 支持 JSONC：`deno.jsonc` 允许注释，直接丢给 `serde_json` 会解析失败。
pub(super) fn deno_tasks(root: &Path) -> Option<Vec<String>> {
    let text = ["deno.json", "deno.jsonc"]
        .iter()
        .find_map(|name| std::fs::read_to_string(root.join(name)).ok())?;
    let value: serde_json::Value = serde_json::from_str(&strip_jsonc(&text)).ok()?;
    let tasks = value.get("tasks")?.as_object()?;
    let mut names: Vec<String> = tasks.keys().cloned().collect();
    names.sort();
    Some(names)
}

/// 去掉 JSONC 的注释。逐字符走一遍而不是按行 `split("//")`：
/// `"url": "https://example.com"` 里的 `//` 不是注释。
fn strip_jsonc(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    let mut in_string = false;
    let mut escaped = false;

    while let Some(ch) = chars.next() {
        if in_string {
            out.push(ch);
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == '"' {
                in_string = false;
            }
            continue;
        }

        if ch == '"' {
            in_string = true;
            out.push(ch);
            continue;
        }
        if ch == '/' && chars.peek() == Some(&'/') {
            for next in chars.by_ref() {
                if next == '\n' {
                    out.push('\n');
                    break;
                }
            }
            continue;
        }
        if ch == '/' && chars.peek() == Some(&'*') {
            chars.next();
            let mut prev = '\0';
            for next in chars.by_ref() {
                if prev == '*' && next == '/' {
                    break;
                }
                prev = next;
            }
            continue;
        }
        out.push(ch);
    }
    out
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
        "vitepress" | "custom" => 5173,
        "vuepress" => 8080,
        "docusaurus" => 3000,
        "astro" => 4321,
        "hexo" => 4000,
        "deno" => 8000,
        _ => 1313,
    }
}

/// Windows 上 `npm` / `npx` / `pnpm` / `hexo` 都是 `.cmd`，
/// `Command::new` 直接起不来，必须经过命令行解释器。其它平台原样返回。
pub(super) fn shell(program: &str, args: Vec<String>) -> (String, Vec<String>) {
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

/// 当前站点的开发命令。既认框架，也认"只是有一份 package.json / deno.json"的
/// 自建站点：识别不出框架不等于跑不起来。
pub fn dev_command(root: &Path) -> Option<DevCommand> {
    let profile = detect(root);
    let id = profile.as_ref().map(|item| item.id).unwrap_or("custom");

    // 两个框架有原生服务器命令，不必经过 package.json
    if id == "hugo" {
        return Some(DevCommand {
            display: "hugo server -D".to_string(),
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
    if id == "hexo" {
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
            display: "hexo server".to_string(),
            program,
            args,
            port: 4000,
            tool: tool.to_string(),
            available: tool_available(tool),
            needs_install: needs_install(root),
        });
    }

    // 没有 package.json 但有 deno.json：Deno 站点（Lume 这类）用 `deno task`
    if !root.join("package.json").is_file() {
        if let Some(task) = deno_dev_task(root) {
            let (program, args) = shell("deno", vec!["task".to_string(), task.clone()]);
            return Some(DevCommand {
                display: format!("deno task {task}"),
                program,
                args,
                port: default_port("deno"),
                tool: "deno".to_string(),
                available: tool_available("deno"),
                needs_install: false,
            });
        }
    }

    let script = script_for(root, &["dev", "docs:dev", "start", "develop", "serve"])?;
    let manager = package_manager(root);
    let (program, args) = shell(manager, vec!["run".to_string(), script.clone()]);
    Some(DevCommand {
        display: format!("{manager} run {script}"),
        program,
        args,
        port: default_port(id),
        tool: manager.to_string(),
        available: tool_available(manager),
        needs_install: needs_install(root),
    })
}

/// Deno 站点里当作"开发服务器"的那个任务。按惯例挑第一个存在的。
fn deno_dev_task(root: &Path) -> Option<String> {
    let tasks = deno_tasks(root)?;
    ["serve", "dev", "start", "watch"]
        .iter()
        .find(|name| tasks.iter().any(|task| task == *name))
        .map(|name| (*name).to_string())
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
        display: format!("{manager} install"),
        program,
        args,
        port: 0,
        tool: manager.to_string(),
        available: tool_available(manager),
        needs_install: needs_install(root),
    })
}

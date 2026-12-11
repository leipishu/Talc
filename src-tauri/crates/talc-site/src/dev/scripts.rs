//! 站点能跑的命令清单。
//!
//! 预览面板把它列成一张表：装依赖、构建、清理、发布、检查……用户不必记得
//! `npm run build` 还是 `hexo generate`，也不必自己开一个终端。
//!
//! 清单只描述"有什么"，不负责跑——跑进程在 `talc-job` 里，与主题安装共用
//! 同一条后台任务通道（进度、输出、取消都在那一层）。

use std::path::Path;

use serde::Serialize;
use ts_rs::TS;

use super::{deno_tasks, json_of, package_manager, shell, tool_available, DevCommand};

/// 命令的用途。界面按它排序、上色，也按它决定"要不要提醒先装依赖"。
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum ScriptKind {
    Install,
    Server,
    Build,
    Deploy,
    Check,
    Clean,
    Other,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct SiteScript {
    /// 执行时用的标识：Node 站点是 `package.json` 里的脚本名，
    /// Hugo / Hexo 是这里定的固定名（`build`、`clean`、`deploy`）。
    pub id: String,
    /// 给人看的命令行。Windows 上真正跑的是 `cmd /C npm …`，
    /// 但那串东西不该出现在界面上。
    pub display: String,
    pub kind: ScriptKind,
}

impl SiteScript {
    fn new(id: &str, display: String, kind: ScriptKind) -> Self {
        Self {
            id: id.to_string(),
            display,
            kind,
        }
    }
}

/// 脚本名 → 用途。只认常见名字，认不出的一律 `Other`，不猜。
fn kind_of(name: &str) -> ScriptKind {
    match name {
        "install" => ScriptKind::Install,
        "dev" | "start" | "serve" | "develop" | "docs:dev" | "server" => ScriptKind::Server,
        "build" | "generate" | "compile" | "docs:build" => ScriptKind::Build,
        "deploy" | "publish" | "release" => ScriptKind::Deploy,
        "test" | "lint" | "check" | "typecheck" | "format" => ScriptKind::Check,
        "clean" | "clear" => ScriptKind::Clean,
        _ => ScriptKind::Other,
    }
}

/// 排序权重：装依赖永远在最前（没它什么都跑不了），构建在发布前，清理垫底。
fn order(kind: ScriptKind) -> u8 {
    match kind {
        ScriptKind::Install => 0,
        ScriptKind::Server => 1,
        ScriptKind::Build => 2,
        ScriptKind::Check => 3,
        ScriptKind::Deploy => 4,
        ScriptKind::Clean => 6,
        ScriptKind::Other => 5,
    }
}

/// 这个站点能跑哪些命令。
///
/// Hugo / Hexo 有原生子命令，按各自的 CLI 给；其余站点读 `package.json`。
/// 有 `package.json` 就一定会给 `install`：那是"建完站点第一件要做的事"。
pub fn site_scripts(root: &Path) -> Vec<SiteScript> {
    let manager = package_manager(root);
    let mut out = Vec::new();
    let id = framework(root);
    let has_package = root.join("package.json").is_file();

    if has_package {
        out.push(SiteScript::new(
            "install",
            format!("{manager} install"),
            ScriptKind::Install,
        ));
    }

    if id.as_deref() == Some("hugo") {
        out.push(SiteScript::new(
            "server",
            "hugo server -D".to_string(),
            ScriptKind::Server,
        ));
        out.push(SiteScript::new(
            "build",
            "hugo".to_string(),
            ScriptKind::Build,
        ));
        out.push(SiteScript::new(
            "clean",
            "hugo --gc".to_string(),
            ScriptKind::Clean,
        ));
    } else if id.as_deref() == Some("hexo") {
        let runner = if root.join("node_modules/hexo").exists() {
            "npx --no-install hexo"
        } else {
            "hexo"
        };
        for (name, kind) in [
            ("server", ScriptKind::Server),
            ("generate", ScriptKind::Build),
            ("clean", ScriptKind::Clean),
            ("deploy", ScriptKind::Deploy),
        ] {
            out.push(SiteScript::new(name, format!("{runner} {name}"), kind));
        }
    } else if has_package {
        // 认不出的框架（自建站点）也照样按 `package.json` 的脚本列：
        // 能不能跑起来跟"我们认不认识这个框架"无关。
        if let Some(scripts) = json_of(root, "package.json")
            .and_then(|value| value.get("scripts").cloned())
            .and_then(|value| value.as_object().cloned())
        {
            for name in scripts.keys() {
                out.push(SiteScript::new(
                    name,
                    format!("{manager} run {name}"),
                    kind_of(name),
                ));
            }
        }
    } else if let Some(tasks) = deno_tasks(root) {
        // Deno 站点（Lume 这类）：`deno.json` 的 tasks 就是它的脚本表
        for name in tasks {
            out.push(SiteScript::new(
                &name,
                format!("deno task {name}"),
                kind_of(&name),
            ));
        }
    }

    // 服务器脚本不进清单：面板顶部的「启动 / 停止」就是它，列出来只会让人
    // 以为要再点一次「运行」才起得来。
    out.retain(|item| item.kind != ScriptKind::Server);
    out.sort_by(|a, b| order(a.kind).cmp(&order(b.kind)).then(a.id.cmp(&b.id)));
    out.dedup_by(|a, b| a.id == b.id);
    out
}

fn framework(root: &Path) -> Option<String> {
    crate::profile::detect(root).map(|profile| profile.id.to_string())
}

/// 某个命令实际要跑什么。找不到这个 id 时给 `None`。
///
/// 与 `dev_command` 同一个形状（`DevCommand`），只是 `port` 恒为 0：
/// 这些命令不是服务器，界面上也不该出现"打开预览"。
pub fn script_command(root: &Path, id: &str) -> Option<DevCommand> {
    // 没有 package.json、有 deno.json：这条命令是 Deno 的任务，不是 npm 脚本
    if !root.join("package.json").is_file() && deno_tasks(root).is_some() {
        let (program, args) = shell("deno", vec!["task".to_string(), id.to_string()]);
        return Some(DevCommand {
            display: format!("deno task {id}"),
            program,
            args,
            port: 0,
            tool: "deno".to_string(),
            available: tool_available("deno"),
            needs_install: false,
        });
    }

    let (display, program, args, tool) = match (framework(root).as_deref(), id) {
        (Some("hugo"), "server") => (
            "hugo server -D".to_string(),
            "hugo".to_string(),
            vec!["server".to_string(), "-D".to_string()],
            "hugo",
        ),
        (Some("hugo"), "build") => ("hugo".to_string(), "hugo".to_string(), Vec::new(), "hugo"),
        (Some("hugo"), "clean") => (
            "hugo --gc".to_string(),
            "hugo".to_string(),
            vec!["--gc".to_string()],
            "hugo",
        ),
        (Some("hexo"), name) => {
            let local = root.join("node_modules/hexo").exists();
            let (program, mut args) = if local {
                shell("npx", vec!["--no-install".to_string(), "hexo".to_string()])
            } else {
                shell("hexo", Vec::new())
            };
            args.push(name.to_string());
            (
                format!("hexo {name}"),
                program,
                args,
                if local { "npx" } else { "hexo" },
            )
        }
        (_, "install") => {
            let manager = package_manager(root);
            let (program, args) = shell(manager, vec!["install".to_string()]);
            (format!("{manager} install"), program, args, manager)
        }
        (_, name) => {
            let manager = package_manager(root);
            let (program, args) = shell(manager, vec!["run".to_string(), name.to_string()]);
            (format!("{manager} run {name}"), program, args, manager)
        }
    };

    Some(DevCommand {
        display,
        program,
        args,
        port: 0,
        tool: tool.to_string(),
        available: tool_available(tool),
        needs_install: super::needs_install(root),
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::fs;

    fn sandbox(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-scripts-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn lists_package_scripts_in_a_useful_order() {
        let dir = sandbox("npm");
        fs::write(
            dir.join("package.json"),
            r#"{"scripts":{"dev":"vitepress dev docs","build":"vitepress build docs","clean":"rimraf dist"}}"#,
        )
        .unwrap();
        fs::create_dir_all(dir.join("docs/.vitepress")).unwrap();
        fs::write(dir.join("docs/.vitepress/config.ts"), "").unwrap();

        let list = site_scripts(&dir);
        let ids: Vec<&str> = list.iter().map(|item| item.id.as_str()).collect();
        // install 永远第一，clean 永远最后
        assert_eq!(ids.first().copied(), Some("install"));
        assert_eq!(ids.last().copied(), Some("clean"));
        assert!(ids.contains(&"build"));
        assert_eq!(list[0].display, "npm install");
        assert!(list.iter().any(|item| item.display == "npm run build"));
        let _ = fs::remove_dir_all(&dir);
    }

    /// Hugo 没有 package.json：清单来自它的 CLI，而不是空的。
    #[test]
    fn hugo_gets_its_own_commands() {
        let dir = sandbox("hugo");
        fs::write(dir.join("hugo.toml"), "").unwrap();
        fs::create_dir_all(dir.join("content")).unwrap();

        let list = site_scripts(&dir);
        let ids: Vec<&str> = list.iter().map(|item| item.id.as_str()).collect();
        // 服务器由面板顶部的「启动」负责，清单里只留维护类命令
        assert_eq!(ids, vec!["build", "clean"]);
        assert!(list.iter().all(|item| !item.display.contains("cmd /C")));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn resolves_a_script_into_a_runnable_command() {
        let dir = sandbox("resolve");
        fs::write(
            dir.join("package.json"),
            r#"{"scripts":{"build":"vitepress build docs"}}"#,
        )
        .unwrap();
        fs::create_dir_all(dir.join("docs/.vitepress")).unwrap();
        fs::write(dir.join("docs/.vitepress/config.ts"), "").unwrap();

        let command = script_command(&dir, "build").unwrap();
        assert!(command.args.contains(&"build".to_string()));
        assert_eq!(command.port, 0);
        assert!(script_command(&dir, "nope").is_some());
        let _ = fs::remove_dir_all(&dir);
    }
}

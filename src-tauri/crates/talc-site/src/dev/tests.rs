use super::*;
use std::fs;

fn sandbox(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-devcmd-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn write(root: &Path, relative: &str, body: &str) {
    let path = root.join(relative);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(path, body).unwrap();
}

#[test]
fn hugo_and_hexo_use_their_own_servers() {
    let dir = sandbox("hugo");
    write(&dir, "hugo.toml", "");
    write(&dir, "content/posts/a.md", "");

    let command = dev_command(&dir).unwrap();
    assert_eq!(command.program, "hugo");
    assert_eq!(command.args[0], "server");
    assert_eq!(command.port, 1313);
    // 这个测试环境没有装 hugo：命令要给出来，但明确标成"不可用"
    assert_eq!(command.tool, "hugo");
    assert_eq!(command.available, tool_available("hugo"));

    let _ = fs::remove_dir_all(&dir);
}

/// 找不到的程序不能报成"可用"——界面上「启动」要能据此变灰。
#[test]
fn missing_tools_are_reported_unavailable() {
    assert!(!tool_available("talc-definitely-not-installed-xyz"));
    assert!(!tool_available("  "));
    // PATH 里的 `cmd` / `sh` 之类一定存在，但名字随平台变，这里只验否定面
}

#[test]
fn vite_based_sites_run_a_script_through_the_lockfile_manager() {
    let dir = sandbox("vitepress");
    write(&dir, "docs/.vitepress/config.ts", "");
    write(&dir, "docs/index.md", "");
    write(&dir, "pnpm-lock.yaml", "");
    write(
        &dir,
        "package.json",
        "{\n  \"scripts\": {\n    \"docs:dev\": \"vitepress dev docs\"\n  }\n}\n",
    );

    let command = dev_command(&dir).unwrap();
    // Windows 上会包一层命令行解释器（npm / pnpm 是 .cmd）
    assert!(command.program == "pnpm" || command.program == "cmd");
    assert!(command
        .args
        .ends_with(&["run".to_string(), "docs:dev".to_string()]));
    assert_eq!(command.port, 5173);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn npm_is_the_fallback_when_no_lockfile_exists() {
    let dir = sandbox("astro");
    write(&dir, "astro.config.mjs", "");
    write(&dir, "src/pages/index.md", "");
    write(
        &dir,
        "package.json",
        "{\n  \"scripts\": {\n    \"dev\": \"astro dev\"\n  }\n}\n",
    );

    let command = dev_command(&dir).unwrap();
    assert!(command.program == "npm" || command.program == "cmd");
    assert!(command
        .args
        .ends_with(&["run".to_string(), "dev".to_string()]));
    assert_eq!(command.port, 4321);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn no_script_means_no_command() {
    let dir = sandbox("empty");
    write(&dir, "astro.config.mjs", "");
    write(&dir, "src/pages/index.md", "");
    write(&dir, "package.json", "{\n  \"scripts\": {}\n}\n");

    assert!(dev_command(&dir).is_none());

    let _ = fs::remove_dir_all(&dir);
}

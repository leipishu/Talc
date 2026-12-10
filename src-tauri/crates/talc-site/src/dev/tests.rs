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

    let _ = fs::remove_dir_all(&dir);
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
    assert_eq!(command.program, "pnpm");
    assert_eq!(command.args, vec!["run", "docs:dev"]);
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
    assert_eq!(command.program, "npm");
    assert_eq!(command.args, vec!["run", "dev"]);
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

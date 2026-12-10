use super::*;
use std::fs;

fn sandbox(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-market-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("content")).unwrap();
    fs::write(dir.join("hugo.toml"), "theme = \"\"\n").unwrap();
    dir
}

#[test]
fn rejects_repos_and_targets_that_could_escape() {
    assert!(safe_repo("https://github.com/adityatelange/hugo-PaperMod"));
    assert!(!safe_repo("https://gitlab.com/a/b"));
    assert!(!safe_repo("https://github.com/a"));
    assert!(!safe_repo("https://github.com/a/b/../../etc"));
    assert!(!safe_repo("git@github.com:a/b.git"));

    assert!(safe_target("themes/PaperMod"));
    assert!(!safe_target("themes/../outside"));
    assert!(!safe_target("themes/a/b"));
    assert!(!safe_target("public/x"));
}

#[test]
fn install_from_refuses_bad_shapes_before_touching_disk() {
    let dir = sandbox("shape");
    let result = check_install(&dir, "https://github.com/a/../b", "themes/x").unwrap();
    assert_eq!(result.reason.as_deref(), Some("unknown"));
    assert!(!dir.join("themes/x").exists());

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn installing_an_existing_target_is_refused() {
    let dir = sandbox("exists");
    fs::create_dir_all(dir.join("themes/PaperMod")).unwrap();

    let result = check_install(
        &dir,
        "https://github.com/adityatelange/hugo-PaperMod",
        "themes/PaperMod",
    )
    .unwrap();
    assert!(!result.applied);
    assert_eq!(result.reason.as_deref(), Some("exists"));
    // 已有目录不能被这次操作动过
    assert!(dir.join("themes/PaperMod").is_dir());

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn unknown_targets_are_refused() {
    let dir = sandbox("unknown");
    let result = check_install(&dir, "https://github.com/a/b", "public/x").unwrap();
    assert_eq!(result.reason.as_deref(), Some("unknown"));
    let _ = fs::remove_dir_all(&dir);
}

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
fn the_bundled_index_parses() {
    let index = index().unwrap();
    assert!(index.version >= 1);
    assert!(index.themes.len() >= 10);
    // 每条都要有能被写进配置的目录名
    for entry in &index.themes {
        assert!(entry.target.starts_with("themes/"), "{}", entry.id);
        assert!(!entry.license.is_empty(), "{}", entry.id);
        assert!(!entry.summary.is_empty(), "{}", entry.id);
    }
}

#[test]
fn market_lists_only_the_sites_framework() {
    let dir = sandbox("filter");
    let themes = market_themes(&dir);
    assert!(!themes.is_empty());
    assert!(themes.iter().all(|item| item.framework == "hugo"));
    assert!(themes.iter().all(|item| !item.installed));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn installed_flag_follows_the_target_directory() {
    let dir = sandbox("installed");
    fs::create_dir_all(dir.join("themes/PaperMod")).unwrap();

    let themes = market_themes(&dir);
    let paper = themes
        .iter()
        .find(|item| item.id == "hugo-papermod")
        .unwrap();
    assert!(paper.installed);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn code_theme_sites_have_no_market() {
    let dir = std::env::temp_dir().join(format!("talc-market-vp-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("docs/.vitepress")).unwrap();
    fs::write(dir.join("docs/.vitepress/config.ts"), "").unwrap();
    fs::write(dir.join("docs/index.md"), "").unwrap();

    assert!(market_themes(&dir).is_empty());

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn installing_an_existing_target_is_refused() {
    let dir = sandbox("exists");
    fs::create_dir_all(dir.join("themes/PaperMod")).unwrap();

    let result = install_from(
        &dir,
        "https://github.com/adityatelange/hugo-PaperMod",
        "themes/PaperMod",
    );
    assert!(!result.applied);
    assert_eq!(result.reason.as_deref(), Some("exists"));

    // 已有目录不能被这次操作动过
    assert!(dir.join("themes/PaperMod").is_dir());

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn unknown_targets_are_refused() {
    let dir = sandbox("unknown");
    let result = install_from(&dir, "https://github.com/a/b", "public/x");
    assert_eq!(result.reason.as_deref(), Some("unknown"));
    let _ = fs::remove_dir_all(&dir);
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
    let result = install_from(&dir, "https://github.com/a/../b", "themes/x");
    assert_eq!(result.reason.as_deref(), Some("unknown"));
    assert!(!dir.join("themes/x").exists());

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn preview_images_come_from_github() {
    assert_eq!(
        preview_of("https://github.com/adityatelange/hugo-PaperMod").as_deref(),
        Some("https://opengraph.githubassets.com/1/adityatelange/hugo-PaperMod")
    );
    assert_eq!(preview_of("https://example.com/x"), None);
}

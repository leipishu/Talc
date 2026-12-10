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

    let result = install_theme(&dir, "hugo-papermod");
    assert!(!result.applied);
    assert_eq!(result.reason.as_deref(), Some("exists"));

    // 已有目录不能被这次操作动过
    assert!(dir.join("themes/PaperMod").is_dir());

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn unknown_ids_are_refused() {
    let dir = sandbox("unknown");
    let result = install_theme(&dir, "nope");
    assert_eq!(result.reason.as_deref(), Some("unknown"));
    let _ = fs::remove_dir_all(&dir);
}

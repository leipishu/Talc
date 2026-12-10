use super::*;
use std::fs;

fn sandbox(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-theme-{tag}-{}", std::process::id()));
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
fn lists_folder_themes_and_marks_the_current_one() {
    let dir = sandbox("hugo");
    write(&dir, "hugo.toml", "theme = \"PaperMod\"\n");
    write(&dir, "content/posts/a.md", "");
    write(
        &dir,
        "themes/PaperMod/theme.toml",
        "name = \"PaperMod\"\nlicense = \"MIT\"\n",
    );
    write(
        &dir,
        "themes/ananke/theme.toml",
        "name = \"ananke\"\nlicense = \"Apache-2.0\"\n",
    );

    let themes = list_themes(&dir);
    assert_eq!(themes.len(), 2);

    let paper = themes.iter().find(|item| item.name == "PaperMod").unwrap();
    assert!(paper.current);
    assert!(paper.removable);
    assert_eq!(paper.source, ThemeSource::Folder);
    assert_eq!(paper.license.as_deref(), Some("MIT"));
    assert_eq!(paper.path, "themes/PaperMod");

    let ananke = themes.iter().find(|item| item.name == "ananke").unwrap();
    assert!(!ananke.current);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn switches_theme_by_patching_one_line() {
    let dir = sandbox("switch");
    write(
        &dir,
        "hugo.toml",
        "baseURL = \"https://example.org/\"\ntheme = \"PaperMod\"\n",
    );
    write(&dir, "content/posts/a.md", "");
    write(&dir, "themes/PaperMod/theme.toml", "");
    write(&dir, "themes/ananke/theme.toml", "");

    let result = switch_theme(&dir, "ananke").unwrap();
    assert!(result.applied);

    let text = fs::read_to_string(dir.join("hugo.toml")).unwrap();
    assert!(text.contains("theme = \"ananke\""));
    assert!(text.contains("https://example.org/"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn refuses_unknown_theme_names() {
    let dir = sandbox("unknown");
    write(&dir, "hugo.toml", "theme = \"PaperMod\"\n");
    write(&dir, "content/posts/a.md", "");
    write(&dir, "themes/PaperMod/theme.toml", "");

    let result = switch_theme(&dir, "ghost").unwrap();
    assert!(!result.applied);
    assert_eq!(result.reason.as_deref(), Some("not_found"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn remove_target_only_returns_folder_themes() {
    let dir = sandbox("remove");
    write(&dir, "hugo.toml", "theme = \"PaperMod\"\n");
    write(&dir, "content/posts/a.md", "");
    write(&dir, "themes/PaperMod/theme.toml", "");

    let path = remove_target(&dir, "PaperMod").unwrap();
    assert!(path.ends_with("themes/PaperMod") || path.ends_with("themes\\PaperMod"));
    assert!(remove_target(&dir, "ghost").is_err());

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn vitepress_reports_its_theme_as_code() {
    let dir = sandbox("vitepress");
    write(
        &dir,
        "docs/.vitepress/config.ts",
        "export default { title: \"x\" };\n",
    );
    write(
        &dir,
        "docs/.vitepress/theme/index.ts",
        "export default {};\n",
    );
    write(&dir, "docs/index.md", "");

    let themes = list_themes(&dir);
    assert_eq!(themes.len(), 1);
    assert_eq!(themes[0].source, ThemeSource::Code);
    assert!(!themes[0].removable);
    assert!(themes[0].current);
    assert_eq!(themes[0].note.as_deref(), Some("theme.noteCode"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn docusaurus_lists_theme_packages_from_package_json() {
    let dir = sandbox("docusaurus");
    write(&dir, "docusaurus.config.js", "");
    write(&dir, "blog/a.md", "");
    write(
        &dir,
        "package.json",
        "{\n  \"dependencies\": {\n    \"docusaurus-theme-classic\": \"^3.0.0\",\n    \"react\": \"^18.0.0\"\n  }\n}\n",
    );

    let themes = list_themes(&dir);
    assert_eq!(themes.len(), 1);
    assert_eq!(themes[0].name, "docusaurus-theme-classic");
    assert_eq!(themes[0].source, ThemeSource::Npm);
    assert!(!themes[0].removable);
    assert_eq!(themes[0].note.as_deref(), Some("theme.noteNpm"));

    let _ = fs::remove_dir_all(&dir);
}

//! 本地图片解析的单元测试。

use super::*;

fn prefixes() -> Vec<AssetPrefix> {
    vec![AssetPrefix {
        url: "/images".into(),
        path: "static/images".into(),
    }]
}

#[test]
fn remote_is_skipped() {
    assert!(is_remote("https://x.y/a.png"));
    assert!(is_remote("data:image/png;base64,AAAA"));
    assert!(!is_remote("assets/a.png"));
}

#[test]
fn resolves_doc_relative_then_root() {
    let got = candidates("./a.png", "C:/vault/posts/p.md", false, "C:/vault", &[]);
    assert_eq!(got, vec!["C:/vault/posts/a.png", "C:/vault/a.png"]);
}

#[test]
fn resolves_site_prefix() {
    let got = candidates(
        "/images/a.png",
        "C:/site/posts/p.md",
        false,
        "C:/site",
        &prefixes(),
    );
    assert_eq!(got, vec!["C:/site/static/images/a.png"]);
}

#[test]
fn respects_root_relative_escape() {
    let got = candidates("../a.png", "C:/vault/p.md", false, "C:/vault", &[]);
    assert_eq!(got, vec!["C:/a.png"]);
}

#[test]
fn decodes_percent_and_suffix() {
    let got = candidates("a%20b.png#x", "C:/vault/p.md", false, "C:/vault", &[]);
    assert_eq!(got, vec!["C:/vault/a b.png"]);
}

#[test]
fn normalizes_windows_absolute() {
    assert_eq!(normalize("C:\\a\\..\\b"), "C:/b");
}

#[test]
fn collects_markdown_and_wiki_refs() {
    let text = "![x](a.png) 与 ![[b.png|300]] 再来一次 ![x](a.png)";
    let got = collect_refs(text);
    assert_eq!(
        got,
        vec![("a.png".to_string(), false), ("b.png".to_string(), true)]
    );
}

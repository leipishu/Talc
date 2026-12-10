//! 手工检查一个站点仓库：画像、分节、配置。
//!
//! `cargo run -p talc-site --example inspect -- ../test/hugo`
//!
//! 只打印，不改文件。用来在本地 fixture（`test/`，不入库）上快速核对
//! 识别结果与字典取值，比开桌面版快得多。

use std::path::Path;

use talc_site::{
    check_site, detect, list_articles, list_data, list_sections, list_themes, market_themes,
    site_config,
};

fn main() {
    let Some(input) = std::env::args().nth(1) else {
        eprintln!("用法: inspect <站点根目录>");
        return;
    };
    let root = Path::new(&input);

    match detect(root) {
        Some(profile) => {
            println!(
                "{} ({}) marker={}",
                profile.name, profile.id, profile.marker
            );
            for item in &profile.roots {
                println!("  root {:<28} {:?}", item.path, item.kind);
            }
            for item in &profile.configs {
                println!(
                    "  cfg  {:<28} {:?} {:?} writable={}",
                    item.path, item.role, item.parse, item.writable
                );
            }
            println!("  sections {:?}", profile.sections.descriptor_names);
            println!("  template {:?}", profile.template);
        }
        None => {
            println!("未识别为站点");
            return;
        }
    }

    println!("\n文章 {} 篇", list_articles(root).len());
    for section in list_sections(root) {
        println!(
            "  {:width$}{}  [{}] {} 篇 order={:?} source={:?}",
            "",
            section.title,
            section.dir,
            section.articles,
            section.order,
            section.source,
            width = section.depth as usize * 2
        );
    }

    if let Some(title) = std::env::args().nth(2) {
        println!("\n新建《{title}》:");
        match talc_site::create_article(root, &title, "2026-12-10 18:00", None, true) {
            Ok(path) => {
                println!("  {path}");
                println!("{}", std::fs::read_to_string(&path).unwrap_or_default());
            }
            Err(err) => println!("  失败: {}", err.code),
        }
    }

    println!("\n主题:");
    for theme in list_themes(root) {
        println!(
            "  {:<28} {:?} current={} removable={} license={:?}",
            theme.name, theme.source, theme.current, theme.removable, theme.license
        );
    }

    println!("\n市场:");
    for item in market_themes(root) {
        println!(
            "  {:<22} {:<12} installed={} target={}",
            item.name, item.license, item.installed, item.target
        );
    }

    println!("\n数据:");
    for file in list_data(root) {
        println!("  {}", file.path);
        for entry in file.entries {
            let fields: Vec<String> = entry
                .fields
                .iter()
                .map(|field| format!("{}={}", field.name, field.value))
                .collect();
            println!(
                "    {} [{}] {}",
                entry.key,
                if entry.writable { "rw" } else { "ro" },
                fields.join(", ")
            );
        }
    }

    println!("\n检查:");
    let issues = check_site(root);
    if issues.is_empty() {
        println!("  无");
    }
    for issue in issues {
        println!(
            "  [{}] {} {} — {}",
            issue.level, issue.code, issue.path, issue.detail
        );
    }

    println!("\n配置:");
    for entry in site_config(root) {
        println!(
            "  {:<30} = {:<34} {}",
            entry.field.key,
            entry.value.as_deref().unwrap_or("—"),
            entry.file.as_deref().unwrap_or("")
        );
    }
}

//! 把 `test/export/*.md` 导出成各格式，产物落在 `test/export/out/`。
//!
//!   cargo run -p talc-converter --example fixtures
//!
//! 图表需要前端预渲染的 SVG：`test/export/assets/` 里放了手工准备的替身，
//! 按「种类 + 原文」配对。这样即使不开 WebView，也能核对 DOCX/PDF 里
//! 图片、矢量图与版式是否正常。

use std::path::{Path, PathBuf};

use talc_converter::{
    export, ExportFormat, ExportOptions, ExportRequest, RenderedAsset, TableExportRequest,
};

fn main() {
    // 与桌面端一致：启动后先预热（字体索引），再看导出的真实耗时
    let warm_started = std::time::Instant::now();
    talc_converter::warm();
    println!("预热 {} ms", warm_started.elapsed().as_millis());

    let root =
        std::fs::canonicalize(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../test/export"))
            .unwrap_or_else(|_| Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../test/export"));
    let out = root.join("out");
    let _ = std::fs::create_dir_all(&out);

    let sources = match std::fs::read_dir(&root) {
        Ok(entries) => entries
            .filter_map(|entry| entry.ok().map(|item| item.path()))
            .filter(|path| path.extension().and_then(|value| value.to_str()) == Some("md"))
            .collect::<Vec<_>>(),
        Err(error) => {
            eprintln!("读不到 {}: {error}", root.display());
            return;
        }
    };

    for source in sources {
        let text = match std::fs::read_to_string(&source) {
            Ok(text) => text,
            Err(error) => {
                eprintln!("读不到 {}: {error}", source.display());
                continue;
            }
        };
        let assets = assets_for(&root, &text);
        for format in [
            ExportFormat::Md,
            ExportFormat::Html,
            ExportFormat::Docx,
            ExportFormat::Pdf,
        ] {
            let target = out.join(format!(
                "{}.{}",
                source
                    .file_stem()
                    .and_then(|value| value.to_str())
                    .unwrap_or("sample"),
                extension(format)
            ));
            // 每次都覆盖同一份产物：带序号的副本会让"看一眼生成结果"变成翻目录
            let _ = std::fs::remove_file(&target);
            let request = ExportRequest {
                path: source.to_string_lossy().to_string(),
                root: Some(root.to_string_lossy().to_string()),
                text: text.clone(),
                format,
                options: ExportOptions {
                    target: Some(target.to_string_lossy().to_string()),
                    ..Default::default()
                },
                assets: assets.clone(),
            };
            match export(&request) {
                Ok(report) => {
                    println!(
                        "{} → {} ({} B, {} ms, {} warnings)",
                        format_name(format),
                        report.path,
                        report.bytes,
                        report.elapsed_ms,
                        report.warnings.len()
                    );
                    for warning in &report.warnings {
                        println!("      · {} {}", warning.code, warning.detail);
                    }
                }
                Err(error) => println!(
                    "{} 失败: {} {}",
                    format_name(format),
                    error.code,
                    error.detail
                ),
            }
        }
        export_table(&out, &source);
    }
}

/// 表格导出：样张里那张四列表格，产物落在同目录的 `sample-table.xlsx`。
fn export_table(out: &Path, source: &Path) {
    let rows = vec![
        vec![
            "左对齐".to_string(),
            "居中".to_string(),
            "右对齐".to_string(),
            "说明".to_string(),
        ],
        vec!["短".into(), "中".into(), "12".into(), "普通单元格".into()],
        vec![
            "一个明显更长的单元格".into(),
            "数据".into(),
            "3456".into(),
            "用来验证列宽估算".into(),
        ],
        vec!["code".into(), "粗".into(), "0".into(), "行内格式".into()],
    ];
    let target = out.join("sample-table.xlsx");
    let _ = std::fs::remove_file(&target);
    let request = TableExportRequest {
        path: Some(source.to_string_lossy().to_string()),
        rows,
        align: vec![
            "left".into(),
            "center".into(),
            "right".into(),
            "left".into(),
        ],
        header: true,
        target: Some(target.to_string_lossy().to_string()),
    };
    match talc_converter::export_table(&request) {
        Ok(report) => println!(
            "xlsx → {} ({} B, {} ms)",
            report.path, report.bytes, report.elapsed_ms
        ),
        Err(error) => println!("xlsx 失败: {} {}", error.code, error.detail),
    }
}

fn extension(format: ExportFormat) -> &'static str {
    match format {
        ExportFormat::Md => "md",
        ExportFormat::Html => "html",
        ExportFormat::Docx => "docx",
        ExportFormat::Pdf => "pdf",
    }
}

fn format_name(format: ExportFormat) -> &'static str {
    match format {
        ExportFormat::Md => "md  ",
        ExportFormat::Html => "html",
        ExportFormat::Docx => "docx",
        ExportFormat::Pdf => "pdf ",
    }
}

/// 样张里的图表：优先用 `assets/` 下的替身 SVG，没有就跳过（导出会降级成代码块）。
fn assets_for(root: &Path, text: &str) -> Vec<RenderedAsset> {
    let mut out = Vec::new();
    let dir = root.join("assets");
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return out;
    };
    let mut files: Vec<PathBuf> = entries
        .filter_map(|entry| entry.ok().map(|item| item.path()))
        .filter(|path| path.extension().and_then(|value| value.to_str()) == Some("svg"))
        .collect();
    files.sort();

    // 序号按"同类文件的第几个"算，不能拿全表下标——两种图各有一份时，
    // 拿全表下标会去配第二张 mermaid（并不存在），资产就静默丢了。
    let mut seen: Vec<(&str, usize)> = Vec::new();
    for path in files.iter() {
        let Some(name) = path.file_name().and_then(|value| value.to_str()) else {
            continue;
        };
        let kind = if name.starts_with("mermaid") {
            "mermaid"
        } else if name.starts_with("canvas") {
            "canvas"
        } else {
            continue;
        };
        let index = match seen.iter_mut().find(|(name, _)| *name == kind) {
            Some((_, at)) => {
                *at += 1;
                *at
            }
            None => {
                seen.push((kind, 0));
                0
            }
        };
        let Some(source) = fence_body(text, kind, index) else {
            continue;
        };
        if let Ok(svg) = std::fs::read_to_string(path) {
            out.push(RenderedAsset {
                kind: kind.to_string(),
                source,
                svg: Some(svg),
                html: None,
            });
        }
    }
    out
}

/// 第 `index` 个 `kind` 围栏的内容，去掉首尾空白。
fn fence_body(text: &str, kind: &str, index: usize) -> Option<String> {
    let mut seen = 0;
    let mut inside = false;
    let mut body = String::new();
    for line in text.lines() {
        let trimmed = line.trim();
        if !inside && trimmed.starts_with("```") && trimmed[3..].trim() == kind {
            if seen == index {
                inside = true;
                body.clear();
                continue;
            }
            seen += 1;
        } else if inside && trimmed == "```" {
            return Some(body.trim().to_string());
        } else if inside {
            body.push_str(line);
            body.push('\n');
        }
    }
    None
}

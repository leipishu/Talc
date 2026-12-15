//! 导出：一份 IR，多个后端。
//!
//! 调用顺序固定：解析一次 → 按格式渲染 → 落盘。跨 IPC 只走一次往返，
//! 典型文档在十毫秒级完成，用户点完"导出"就该看到结果。
//!
//! 这里不做"要不要覆盖"的猜测：目标已存在就自动改名（`名字 (2).docx`），
//! 用户要指定路径就走弹窗里的"另存为"。

mod api;
mod assets;
mod emit;
mod ir;
mod parse;
mod raster;
mod theme;

use std::path::{Path, PathBuf};
use std::time::Instant;

pub use api::{
    CalloutLabels, ExportFormat, ExportOptions, ExportReport, ExportRequest, ExportTheme,
    ExportWarning, Paper, RenderedAsset, TableExportRequest,
};
pub use ir::Document;
pub use parse::Parsed;

/// 调试用：把 IR 打成一行一行的标签，方便核对解析结果。
#[doc(hidden)]
pub fn parse_for_debug(text: &str) -> String {
    let parsed = parse::parse(text, &[]);
    let mut out = String::new();
    for block in &parsed.doc.blocks {
        out.push_str(&format!("{}\n", kind_of(block)));
    }
    out
}

#[doc(hidden)]
fn kind_of(block: &ir::Block) -> String {
    match block {
        ir::Block::Heading { level, .. } => format!("h{level}"),
        ir::Block::Para(inlines) => format!("p({})", ir::flatten(inlines)),
        ir::Block::List { items, ordered, .. } => {
            format!("list{}({})", if *ordered { "1" } else { "-" }, items.len())
        }
        ir::Block::Quote(inner) => format!("quote({})", inner.len()),
        ir::Block::Callout { kind, blocks } => format!("callout:{:?}({})", kind, blocks.len()),
        ir::Block::Code { lang, .. } => format!("code:{:?}", lang),
        ir::Block::Table(t) => format!("table({}x{})", t.rows.len() + 1, t.columns()),
        ir::Block::Rule => "rule".into(),
        ir::Block::Math { display, .. } => format!("math(display={display})"),
        ir::Block::Diagram { kind, svg, .. } => {
            format!("diagram:{}(svg={})", kind.id(), svg.is_some())
        }
        ir::Block::Image(_) => "image".into(),
        ir::Block::FootnoteDef { label, .. } => format!("fn:{label}"),
        ir::Block::Html(_) => "html".into(),
    }
}

use talc_core::{codes, AppError};

/// 导出并落盘。返回的报告里带真实路径、字节数与耗时。
pub fn export(request: &ExportRequest) -> Result<ExportReport, AppError> {
    let started = Instant::now();
    let mut warnings = Vec::new();
    let bytes = match request.format {
        ExportFormat::Md => emit::md::render(&request.text),
        ExportFormat::Html => {
            let parsed = parse::parse(&request.text, &request.assets);
            warnings.extend(parsed.warnings);
            let theme = theme::Theme::web(request.options.theme, request.options.scale);
            emit::html::render(&parsed.doc, request, &theme, &mut warnings).into_bytes()
        }
        ExportFormat::Docx => {
            let parsed = parse::parse(&request.text, &request.assets);
            warnings.extend(parsed.warnings);
            let theme = emit::print_theme(&request.options);
            emit::docx::render(&parsed.doc, request, &theme, &mut warnings)
                .map_err(|detail| AppError::new(codes::EXPORT_FAILED, detail))?
        }
        ExportFormat::Pdf => {
            let parsed = parse::parse(&request.text, &request.assets);
            warnings.extend(parsed.warnings);
            let theme = emit::print_theme(&request.options);
            emit::pdf::render(&parsed.doc, request, &theme, &mut warnings)
                .map_err(|detail| AppError::new(codes::EXPORT_FAILED, detail))?
        }
    };

    let target = resolve_target(
        &request.path,
        request.format,
        request.options.target.as_deref(),
    )?;
    write(&target, &bytes)?;

    Ok(ExportReport {
        path: target.to_string_lossy().to_string(),
        bytes: bytes.len() as u64,
        elapsed_ms: started.elapsed().as_millis() as u64,
        warnings,
    })
}

/// 表格导出（xlsx）。输入是编辑器里那张表的行列，不经过 Markdown 解析。
pub fn export_table(request: &TableExportRequest) -> Result<ExportReport, AppError> {
    let started = Instant::now();
    let bytes = emit::xlsx::render(request)
        .map_err(|detail| AppError::new(codes::EXPORT_FAILED, detail))?;

    // 目标：源笔记旁边、同名 `.xlsx`；同名已存在就加序号
    let base = match request.target.as_deref() {
        Some(target) if !target.trim().is_empty() => PathBuf::from(target.trim()),
        _ => match request.path.as_deref() {
            Some(path) => Path::new(path).with_extension("xlsx"),
            None => return Err(AppError::new(codes::PATH_EMPTY, "表格导出缺少目标路径")),
        },
    };
    let target = unique(base);
    write(&target, &bytes)?;

    Ok(ExportReport {
        path: target.to_string_lossy().to_string(),
        bytes: bytes.len() as u64,
        elapsed_ms: started.elapsed().as_millis() as u64,
        warnings: Vec::new(),
    })
}

/// 预热：把字体扫描这类一次性成本挪到启动后的空闲窗口。
///
/// 目前只有 resvg 的系统字体索引（首次栅格化要几百毫秒）。PDF 的 Typst
/// 字体库也挂在这里，调用方不必知道底下有几个引擎。
pub fn warm() {
    raster::warm();
    emit::pdf::warm();
}

pub fn extension_of(format: ExportFormat) -> &'static str {
    match format {
        ExportFormat::Md => "md",
        ExportFormat::Html => "html",
        ExportFormat::Docx => "docx",
        ExportFormat::Pdf => "pdf",
    }
}

/// 目标路径：显式给了就用，否则同目录同名换扩展名；已存在则自动加序号。
fn resolve_target(
    source: &str,
    format: ExportFormat,
    explicit: Option<&str>,
) -> Result<PathBuf, AppError> {
    let base = match explicit {
        Some(target) if !target.trim().is_empty() => PathBuf::from(target.trim()),
        _ => Path::new(source).with_extension(extension_of(format)),
    };
    Ok(unique(base))
}

fn unique(path: PathBuf) -> PathBuf {
    if !path.exists() {
        return path;
    }
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("export")
        .to_string();
    let ext = path
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_string);
    let parent = path.parent().map(Path::to_path_buf).unwrap_or_default();

    for index in 2..1000 {
        let name = match &ext {
            Some(ext) => format!("{stem} ({index}).{ext}"),
            None => format!("{stem} ({index})"),
        };
        let candidate = parent.join(name);
        if !candidate.exists() {
            return candidate;
        }
    }
    path
}

fn write(target: &Path, bytes: &[u8]) -> Result<(), AppError> {
    if let Some(parent) = target.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            std::fs::create_dir_all(parent)
                .map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
        }
    }
    std::fs::write(target, bytes).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn extension_follows_format() {
        assert_eq!(extension_of(ExportFormat::Html), "html");
        assert_eq!(extension_of(ExportFormat::Pdf), "pdf");
    }

    #[test]
    fn target_replaces_extension() {
        let path = resolve_target("/tmp/note.md", ExportFormat::Html, None).expect("target");
        assert_eq!(path.to_string_lossy(), "/tmp/note.html");
    }
}

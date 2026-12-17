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
mod theme;

use std::path::{Path, PathBuf};
use std::time::Instant;

pub use api::{
    CalloutLabels, CodeSpan, ExportFormat, ExportOptions, ExportReport, ExportRequest, ExportTheme,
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
            let theme = theme::Theme::web(
                request.options.theme,
                request.options.scale,
                request.options.line_height,
            );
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
            return Err(AppError::new(
                codes::EXPORT_FAILED,
                "PDF 由桌面端经系统浏览器打印生成",
            ));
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

    // 显式目标来自保存对话框：用户已经确认过覆盖，不能再偷偷加序号。
    let target = match request.target.as_deref() {
        Some(target) if !target.trim().is_empty() => PathBuf::from(target.trim()),
        _ => match request.path.as_deref() {
            Some(path) => unique(Path::new(path).with_extension("xlsx")),
            None => return Err(AppError::new(codes::PATH_EMPTY, "表格导出缺少目标路径")),
        },
    };
    write(&target, &bytes)?;

    Ok(ExportReport {
        path: target.to_string_lossy().to_string(),
        bytes: bytes.len() as u64,
        elapsed_ms: started.elapsed().as_millis() as u64,
        warnings: Vec::new(),
    })
}

/// 渲染单文件 HTML。HTML 导出与桌面端 PDF 打印共用这一份输出。
pub fn render_html_document(
    request: &ExportRequest,
) -> Result<(String, Vec<ExportWarning>), AppError> {
    let parsed = parse::parse(&request.text, &request.assets);
    let mut warnings = parsed.warnings;
    // PDF 走打印，固定浅色主题；并强制内嵌图片，保证临时 HTML 是单文件。
    let theme = theme::Theme::web(
        ExportTheme::Print,
        request.options.scale,
        request.options.line_height,
    );
    let mut options = request.options.clone();
    options.embed_images = true;
    let mut req = request.clone();
    req.options = options;
    let html = emit::html::render(&parsed.doc, &req, &theme, &mut warnings);
    Ok((html, warnings))
}

/// 导出弹窗左侧的实时预览：HTML 用所选主题，Word/PDF 用打印主题（HTML 近似），
/// 图片强制内嵌，保证预览在 Shadow DOM 里不依赖导出文件所在目录。
pub fn render_preview(request: &ExportRequest) -> Result<String, AppError> {
    if request.format == ExportFormat::Md {
        return Ok(String::from_utf8_lossy(&emit::md::render(&request.text)).into_owned());
    }
    let parsed = parse::parse(&request.text, &request.assets);
    let mut warnings = parsed.warnings;
    let theme = match request.format {
        ExportFormat::Html => theme::Theme::web(
            request.options.theme,
            request.options.scale,
            request.options.line_height,
        ),
        _ => theme::Theme::web(
            ExportTheme::Print,
            request.options.scale,
            request.options.line_height,
        ),
    };
    let mut options = request.options.clone();
    options.embed_images = true;
    let mut req = request.clone();
    req.options = options;
    Ok(emit::html::render(&parsed.doc, &req, &theme, &mut warnings))
}

/// 默认输出路径（同目录同名换扩展名；已存在自动加序号）。
pub fn resolve_export_target(request: &ExportRequest) -> Result<PathBuf, AppError> {
    resolve_target(
        &request.path,
        request.format,
        request.options.target.as_deref(),
    )
}

/// 建好目标文件的父目录；PDF 由外部打印进程写盘时也要先保证目录存在。
pub fn ensure_parent(path: &Path) -> Result<(), AppError> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            std::fs::create_dir_all(parent)
                .map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
        }
    }
    Ok(())
}

pub fn extension_of(format: ExportFormat) -> &'static str {
    match format {
        ExportFormat::Md => "md",
        ExportFormat::Html => "html",
        ExportFormat::Docx => "docx",
        ExportFormat::Pdf => "pdf",
    }
}

/// 目标路径：显式给了就原样用（用户已在保存对话框里确认覆盖），
/// 否则同目录同名换扩展名；只有默认名才自动加序号。
fn resolve_target(
    source: &str,
    format: ExportFormat,
    explicit: Option<&str>,
) -> Result<PathBuf, AppError> {
    match explicit {
        Some(target) if !target.trim().is_empty() => Ok(PathBuf::from(target.trim())),
        _ => Ok(unique(
            Path::new(source).with_extension(extension_of(format)),
        )),
    }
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
    ensure_parent(target)?;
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

    fn request(text: &str, format: ExportFormat) -> ExportRequest {
        ExportRequest {
            path: "/tmp/note.md".into(),
            root: None,
            text: text.into(),
            format,
            options: ExportOptions::default(),
            assets: Vec::new(),
        }
    }

    #[test]
    fn preview_reflects_layout_options() {
        let mut req = request("# 标题\n\n正文", ExportFormat::Html);
        req.options.line_height = 1.15;
        req.options.image_width = 60.0;
        let html = render_preview(&req).expect("preview");
        assert!(html.contains("--line: 1.93"));
        assert!(html.contains("--image-width: 60%"));
    }

    #[test]
    fn html_diff_falls_back_to_red_green() {
        let html = render_preview(&request("```diff\n- old\n+ new\n```\n", ExportFormat::Html))
            .expect("preview");
        assert!(html.contains("color:#d70015"));
        assert!(html.contains("color:#3f8f4a"));
    }

    #[test]
    fn html_code_lines_are_print_breakable() {
        let html =
            render_preview(&request("```ts\na\n\nb\n```\n", ExportFormat::Html)).expect("preview");
        assert!(html.contains("<pre class=\"code\">"));
        assert!(html.contains("<span style=\"display:block;break-inside:avoid\">a</span>"));
        assert!(html.contains("<span style=\"display:block;break-inside:avoid\"><br></span>"));
    }

    #[test]
    fn docx_code_block_ignores_proof_and_keeps_app_color() {
        use std::io::Read;
        let text = "```toml\n[renderer]\nhtml = true\n```\n";
        let assets = vec![RenderedAsset {
            kind: "code:toml".into(),
            source: "[renderer]\nhtml = true".into(),
            svg: None,
            png: None,
            spans: Some(vec![
                vec![CodeSpan {
                    text: "[renderer]".into(),
                    color: Some("#3a6fd8".into()),
                }],
                vec![CodeSpan {
                    text: "html = true".into(),
                    color: Some("#b06f00".into()),
                }],
            ]),
            bytes: None,
        }];
        let mut req = request(text, ExportFormat::Docx);
        req.assets = assets;
        let parsed = parse::parse(&req.text, &req.assets);
        let mut warnings = Vec::new();
        let bytes = emit::docx::render(
            &parsed.doc,
            &req,
            &emit::print_theme(&req.options),
            &mut warnings,
        )
        .expect("docx");
        let mut archive = zip::ZipArchive::new(std::io::Cursor::new(bytes)).expect("zip");
        let mut xml = String::new();
        archive
            .by_name("word/document.xml")
            .expect("document")
            .read_to_string(&mut xml)
            .expect("read");
        assert!(xml.contains("<w:noProof/>"));
        assert!(xml.contains("3A6FD8"));
        assert!(xml.contains("B06F00"));
        // 代码块行必须能跨页：既不能锁住整行，也不能把多行塞进一个段落
        assert!(!xml.contains("<w:cantSplit"));
        assert!(!xml.contains("<w:br"));
    }
}

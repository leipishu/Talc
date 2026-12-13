//! PDF 后端：把 IR 写成 Typst 源码，在进程内编译成 PDF。
//!
//! 用 Typst 而不是自己排版的理由只有一个：产物必须是**真文本**——可选中、
//! 可复制、能搜到中文，公式还是矢量。为此需要一套完整的排版引擎，而 Typst
//! 正好是能当库用的那个。
//!
//! 字体来自系统（雅黑 / Consolas / Georgia），扫一次缓存起来；`warm()` 会把
//! 这次扫描挪到启动后的空闲窗口，用户点"导出"时不必再等。

mod code;
mod table;
mod fonts;
mod markup;
mod math;
mod paper;
mod text;

use std::collections::HashMap;

use typst::diag::{FileError, FileResult};
use typst::foundations::{Bytes, Datetime};
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::LibraryExt as _;
use typst::{Library, World};
use typst_layout::PagedDocument;

use crate::api::{ExportRequest, ExportWarning};
use crate::ir::Document;
use crate::theme::Theme;

pub fn render(
    doc: &Document,
    req: &ExportRequest,
    theme: &Theme,
    warnings: &mut Vec<ExportWarning>,
) -> Result<Vec<u8>, String> {
    let math_fonts = fonts::math_families();
    let rendered = markup::document(doc, req, theme, warnings, &math_fonts);
    let world = PdfWorld::new(rendered.source, rendered.files)?;

    let compiled = typst::compile::<PagedDocument>(&world);
    let document = match compiled.output {
        Ok(document) => document,
        Err(errors) => {
            let detail = errors
                .iter()
                .map(|error| {
                    let hints = error
                        .hints
                        .iter()
                        .map(|hint| hint.v.to_string())
                        .collect::<Vec<_>>()
                        .join(" / ");
                    format!(
                        "{}{}",
                        error.message,
                        if hints.is_empty() {
                            String::new()
                        } else {
                            format!("（{hints}）")
                        }
                    )
                })
                .collect::<Vec<_>>()
                .join("；");
            return Err(format!("Typst 编译失败：{detail}"));
        }
    };
    for warning in compiled.warnings {
        warnings.push(ExportWarning {
            code: "pdf_warning".into(),
            detail: warning.message.to_string(),
        });
    }

    let options = typst_pdf::PdfOptions::default();
    typst_pdf::pdf(&document, &options).map_err(|errors| {
        let detail = errors
            .iter()
            .map(|error| error.message.to_string())
            .collect::<Vec<_>>()
            .join("；");
        format!("PDF 导出失败：{detail}")
    })
}

/// 预热：字体索引是这条路径上唯一的一次性成本。
pub fn warm() {
    let _ = fonts::shared();
}

struct PdfWorld {
    library: LazyHash<Library>,
    book: LazyHash<FontBook>,
    fonts: Vec<Font>,
    main: FileId,
    source: Source,
    files: HashMap<FileId, Bytes>,
}

impl PdfWorld {
    fn new(source: String, files: Vec<(String, Vec<u8>)>) -> Result<Self, String> {
        let fonts = fonts::shared();
        let main = file_id("/main.typ")?;
        let mut map = HashMap::new();
        for (path, bytes) in files {
            map.insert(file_id(&path)?, Bytes::new(bytes));
        }
        Ok(Self {
            library: LazyHash::new(Library::default()),
            book: LazyHash::new(fonts.book.clone()),
            fonts: fonts.fonts.clone(),
            main,
            source: Source::new(main, source),
            files: map,
        })
    }
}

/// 路径由我们自己拼，正常不会失败；真失败了就当导出错误返回，
/// 不 panic 也不静默丢文件。
fn file_id(path: &str) -> Result<FileId, String> {
    let vpath = VirtualPath::new(path).map_err(|_| format!("非法资源路径：{path}"))?;
    Ok(FileId::new(RootedPath::new(VirtualRoot::Project, vpath)))
}

impl World for PdfWorld {
    fn library(&self) -> &LazyHash<Library> {
        &self.library
    }

    fn book(&self) -> &LazyHash<FontBook> {
        &self.book
    }

    fn main(&self) -> FileId {
        self.main
    }

    fn source(&self, id: FileId) -> FileResult<Source> {
        if id == self.main {
            Ok(self.source.clone())
        } else {
            Err(FileError::NotFound(std::path::PathBuf::from(
                id.vpath().get_without_slash(),
            )))
        }
    }

    fn file(&self, id: FileId) -> FileResult<Bytes> {
        self.files.get(&id).cloned().ok_or_else(|| {
            FileError::NotFound(std::path::PathBuf::from(id.vpath().get_without_slash()))
        })
    }

    fn font(&self, index: usize) -> Option<Font> {
        self.fonts.get(index).cloned()
    }

    fn today(&self, _offset: Option<typst::foundations::Duration>) -> Option<Datetime> {
        None
    }
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    fn compile(source: &str) -> Result<(), String> {
        let world = PdfWorld::new(source.to_string(), Vec::new())?;
        match typst::compile::<PagedDocument>(&world).output {
            Ok(_) => Ok(()),
            Err(errors) => Err(errors
                .iter()
                .map(|error| error.message.to_string())
                .collect::<Vec<_>>()
                .join("；")),
        }
    }

    /// 字体是系统资源：CI 的 Ubuntu runner 上没有雅黑，测试必须用
    /// "当前机器真有的族"，否则换个环境就红。
    fn sample_family() -> Option<String> {
        fonts::families().first().map(|name| (*name).to_string())
    }

    #[test]
    fn plain_text_compiles() {
        let Some(family) = sample_family() else {
            return;
        };
        compile(&format!("#set text(font: \"{family}\")\n你好 world\n")).expect("纯文本应当能编译");
    }

    #[test]
    fn math_compiles() {
        let Some(family) = sample_family() else {
            return;
        };
        compile(&format!(
            "#set text(font: \"{family}\")\n\
#show math.equation: set text(font: (\"{family}\"))\n\
$ frac(a, b) + sqrt(x) $\n"
        ))
        .expect("公式应当能编译");
    }
}

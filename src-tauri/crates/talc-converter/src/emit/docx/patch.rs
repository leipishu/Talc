//! 把占位标记换成 OMML。
//!
//! docx-rs 没有"插入原始 XML"的入口，而公式必须是 `<m:oMath>` 才是 Word 的
//! 原生可编辑对象。所以走一条可控的后处理：生成时把公式写成唯一标记，
//! 打包后重写 `word/document.xml`，把标记所在的整个 run 换掉。
//!
//! 两件事必须做对，否则 Word 会报"内容有问题"：
//!   1. 根元素补上 `xmlns:m`（docx-rs 不声明它）；
//!   2. 替换的粒度是**整个 `<w:r>`**，不能只换文字。

use std::io::{Cursor, Read, Write};

use zip::write::SimpleFileOptions;
use zip::{ZipArchive, ZipWriter};

use crate::api::ExportWarning;

use super::omml;

pub fn rewrite(
    bytes: Vec<u8>,
    math: &[(String, String)],
    warnings: &mut Vec<ExportWarning>,
) -> Result<Vec<u8>, String> {
    let mut archive =
        ZipArchive::new(Cursor::new(bytes)).map_err(|error| format!("解包 docx 失败：{error}"))?;
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));

    for index in 0..archive.len() {
        let mut entry = archive
            .by_index(index)
            .map_err(|error| format!("读取 docx 条目失败：{error}"))?;
        let name = entry
            .name()
            .map_err(|error| format!("读取 docx 条目名失败：{error}"))?
            .into_owned();
        let options = SimpleFileOptions::default()
            .compression_method(entry.compression())
            .last_modified_time(entry.last_modified().unwrap_or_default());

        if name == "word/footnotes.xml" {
            // Word 要求脚注部件里先有两条"分隔符"脚注（id -1 / 0），
            // 缺了它们整份脚注会被丢掉——正文里连编号都看不见。
            let mut xml = String::new();
            entry
                .read_to_string(&mut xml)
                .map_err(|error| format!("读取脚注失败：{error}"))?;
            writer
                .start_file(name, options)
                .map_err(|error| error.to_string())?;
            writer
                .write_all(patch_footnotes(&xml).as_bytes())
                .map_err(|error| error.to_string())?;
            continue;
        }

        if name == "word/document.xml" {
            let mut xml = String::new();
            entry
                .read_to_string(&mut xml)
                .map_err(|error| format!("读取正文失败：{error}"))?;
            let patched = patch_document(&xml, math, warnings);
            writer
                .start_file(name, options)
                .map_err(|error| error.to_string())?;
            writer
                .write_all(patched.as_bytes())
                .map_err(|error| error.to_string())?;
            continue;
        }

        writer
            .start_file(name, options)
            .map_err(|error| error.to_string())?;
        let mut buffer = Vec::new();
        entry
            .read_to_end(&mut buffer)
            .map_err(|error| format!("读取条目失败：{error}"))?;
        writer
            .write_all(&buffer)
            .map_err(|error| error.to_string())?;
    }

    let cursor = writer.finish().map_err(|error| error.to_string())?;
    Ok(cursor.into_inner())
}

fn patch_document(
    xml: &str,
    math: &[(String, String)],
    warnings: &mut Vec<ExportWarning>,
) -> String {
    let mut out = ensure_namespace(xml).to_string();
    for (marker, omml) in math {
        match replace_run(&out, marker, omml) {
            Some(next) => out = next,
            None => warnings.push(ExportWarning {
                code: "math_plain".into(),
                detail: format!("公式占位未找到：{marker}"),
            }),
        }
    }
    patch_code_proof(&out)
}

/// 代码 run 的 rPr 里补 `<w:noProof/>`：Word 默认会对等宽代码做拼写检查，
/// 满屏红色波浪线非常吵。docx-rs 没有暴露 noProof 字段，只能在打包后补 XML。
/// 插在 `<w:color>` / `<w:sz>` 之前，保持 OOXML 的 rPr 子元素顺序。
fn patch_code_proof(xml: &str) -> String {
    const CLOSE: &str = "</w:rPr>";
    let mut out = String::with_capacity(xml.len() + 64);
    let mut at = 0;
    while let Some(rel) = xml[at..].find("<w:rPr") {
        let start = at + rel;
        let Some(open_rel) = xml[start..].find('>') else {
            break;
        };
        let open_end = start + open_rel + 1;
        let Some(close_rel) = xml[open_end..].find(CLOSE) else {
            break;
        };
        let close = open_end + close_rel;
        out.push_str(&xml[at..open_end]);
        let inner = &xml[open_end..close];
        if inner.contains("w:ascii=\"Consolas\"") && !inner.contains("<w:noProof") {
            match inner.find("<w:color").or_else(|| inner.find("<w:sz")) {
                Some(pos) => {
                    out.push_str(&inner[..pos]);
                    out.push_str("<w:noProof/>");
                    out.push_str(&inner[pos..]);
                }
                None => {
                    out.push_str(inner);
                    out.push_str("<w:noProof/>");
                }
            }
        } else {
            out.push_str(inner);
        }
        out.push_str(CLOSE);
        at = close + CLOSE.len();
    }
    out.push_str(&xml[at..]);
    out
}

/// 根元素上没有 `xmlns:m` 时补一个。没有它，`<m:oMath>` 会被当成未知元素。
fn ensure_namespace(xml: &str) -> std::borrow::Cow<'_, str> {
    if xml.contains("xmlns:m=") {
        return std::borrow::Cow::Borrowed(xml);
    }
    match xml.find("<w:document ") {
        Some(at) => {
            let insert = at + "<w:document ".len();
            let mut out = String::with_capacity(xml.len() + omml::NAMESPACE.len() + 1);
            out.push_str(&xml[..insert]);
            out.push_str(omml::NAMESPACE);
            out.push(' ');
            out.push_str(&xml[insert..]);
            std::borrow::Cow::Owned(out)
        }
        None => std::borrow::Cow::Borrowed(xml),
    }
}

/// 把包含 `marker` 的那个 `<w:r>` 整段换成 OMML。
fn replace_run(xml: &str, marker: &str, omml: &str) -> Option<String> {
    let at = xml.find(marker)?;
    let start = xml[..at]
        .rfind("<w:r>")
        .or_else(|| xml[..at].rfind("<w:r "))?;
    let end = xml[at..]
        .find("</w:r>")
        .map(|offset| at + offset + "</w:r>".len())?;
    if end <= start {
        return None;
    }
    let mut out = String::with_capacity(xml.len() + omml.len());
    out.push_str(&xml[..start]);
    out.push_str(omml);
    out.push_str(&xml[end..]);
    Some(out)
}

/// 给脚注部件补上分隔符。已经有 `w:type="separator"` 就原样返回。
fn patch_footnotes(xml: &str) -> String {
    if xml.contains("w:type=\"separator\"") {
        return xml.to_string();
    }
    let Some(open) = xml.find("<w:footnotes") else {
        return xml.to_string();
    };
    let Some(end) = xml[open..].find('>') else {
        return xml.to_string();
    };
    let at = open + end + 1;
    let separators = concat!(
        r#"<w:footnote w:type="separator" w:id="-1"><w:p><w:pPr>"#,
        r#"<w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>"#,
        r#"<w:r><w:separator/></w:r></w:p></w:footnote>"#,
        r#"<w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:pPr>"#,
        r#"<w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>"#,
        r#"<w:r><w:continuationSeparator/></w:r></w:p></w:footnote>"#
    );
    format!("{}{}{}", &xml[..at], separators, &xml[at..])
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn replaces_whole_run() {
        let xml = r#"<w:p><w:r><w:rPr/><w:t>TALCMATH000001</w:t></w:r></w:p>"#;
        let out = replace_run(xml, "TALCMATH000001", "<m:oMath>x</m:oMath>").expect("替换");
        assert_eq!(out, "<w:p><m:oMath>x</m:oMath></w:p>");
    }

    #[test]
    fn adds_math_namespace_once() {
        let xml = r#"<w:document xmlns:w="w"><w:body/></w:document>"#;
        let out = ensure_namespace(xml);
        assert!(out.contains("xmlns:m="));
        let twice = ensure_namespace(&out);
        assert_eq!(twice.matches("xmlns:m=").count(), 1);
    }

    #[test]
    fn missing_marker_returns_none() {
        assert!(replace_run("<w:p/>", "TALCMATH000009", "<m:oMath/>").is_none());
    }

    #[test]
    fn adds_no_proof_to_code_runs() {
        let xml = r#"<w:r><w:rPr><w:rFonts w:ascii="Consolas"/><w:color w:val="2B2B2E"/><w:sz w:val="18"/></w:rPr><w:t>x</w:t></w:r>"#;
        let out = patch_code_proof(xml);
        assert!(out.contains(r#"<w:rFonts w:ascii="Consolas"/><w:noProof/><w:color"#));
        assert_eq!(out.matches("<w:noProof/>").count(), 1);
        assert_eq!(patch_code_proof(&out), out);
    }
}

//! OMML 元素拼装。Word 的原生公式就是这套标签，写对了公式在 Word 里可编辑。
//!
//! 只做"把字符串拼成合法结构"这一件事；TeX 怎么拆解在 `tex.rs`。

fn esc(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// 一段公式文本。`plain` 为真时按正体排（`\text{}` 与 `\mathrm{}`）。
pub fn run(text: &str, plain: bool) -> String {
    if text.is_empty() {
        return String::new();
    }
    let style = if plain {
        r#"<m:rPr><m:sty m:val="p"/></m:rPr>"#
    } else {
        ""
    };
    format!(
        r#"<m:r>{style}<m:t xml:space="preserve">{}</m:t></m:r>"#,
        esc(text)
    )
}

pub fn frac(num: &str, den: &str) -> String {
    format!("<m:f><m:num>{num}</m:num><m:den>{den}</m:den></m:f>")
}

pub fn sup(base: &str, sup: &str) -> String {
    format!("<m:sSup><m:e>{base}</m:e><m:sup>{sup}</m:sup></m:sSup>")
}

pub fn sub(base: &str, sub: &str) -> String {
    format!("<m:sSub><m:e>{base}</m:e><m:sub>{sub}</m:sub></m:sSub>")
}

pub fn subsup(base: &str, sub: &str, sup: &str) -> String {
    format!("<m:sSubSup><m:e>{base}</m:e><m:sub>{sub}</m:sub><m:sup>{sup}</m:sup></m:sSubSup>")
}

/// `\sqrt{x}`（无根指数）与 `\sqrt[n]{x}`。
pub fn radical(body: &str, degree: Option<&str>) -> String {
    match degree {
        Some(degree) => format!(
            r#"<m:rad><m:radPr><m:degHide m:val="0"/></m:radPr><m:deg>{degree}</m:deg><m:e>{body}</m:e></m:rad>"#
        ),
        None => format!(
            r#"<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>{body}</m:e></m:rad>"#
        ),
    }
}

/// 求和、积分这类 n 元运算符。`limits` 决定上下限是写在上下还是右侧。
pub fn nary(chr: &str, limits: bool, sub: &str, sup: &str, body: &str) -> String {
    let location = if limits { "undOvr" } else { "subSup" };
    let sub_hide = if sub.is_empty() { "1" } else { "0" };
    let sup_hide = if sup.is_empty() { "1" } else { "0" };
    format!(
        r#"<m:nary><m:naryPr><m:chr m:val="{chr}"/><m:limLoc m:val="{location}"/><m:subHide m:val="{sub_hide}"/><m:supHide m:val="{sup_hide}"/></m:naryPr><m:sub>{sub}</m:sub><m:sup>{sup}</m:sup><m:e>{body}</m:e></m:nary>"#
    )
}

pub fn delim(begin: &str, end: &str, body: &str) -> String {
    format!(
        r#"<m:d><m:dPr><m:begChr m:val="{begin}"/><m:endChr m:val="{end}"/></m:dPr><m:e>{body}</m:e></m:d>"#
    )
}

pub fn accent(chr: &str, body: &str) -> String {
    format!(r#"<m:acc><m:accPr><m:chr m:val="{chr}"/></m:accPr><m:e>{body}</m:e></m:acc>"#)
}

/// 上划线 / 下划线。
pub fn bar(body: &str, top: bool) -> String {
    let pos = if top { "top" } else { "bot" };
    format!(r#"<m:bar><m:barPr><m:pos m:val="{pos}"/></m:barPr><m:e>{body}</m:e></m:bar>"#)
}

/// 矩阵：`rows` 是逐行的单元格 OMML。
pub fn matrix(rows: &[Vec<String>]) -> String {
    let columns = rows.iter().map(Vec::len).max().unwrap_or(1).max(1);
    let grid: String = (0..columns)
        .map(|_| r#"<m:mc><m:mcPr><m:count m:val="1"/><m:mcJc m:val="center"/></m:mcPr></m:mc>"#)
        .collect();
    let body: String = rows
        .iter()
        .map(|row| {
            let cells: String = (0..columns)
                .map(|index| {
                    let cell = row.get(index).cloned().unwrap_or_default();
                    format!("<m:e>{cell}</m:e>")
                })
                .collect();
            format!("<m:mr>{cells}</m:mr>")
        })
        .collect();
    format!("<m:m><m:mPr><m:mcs>{grid}</m:mcs></m:mPr>{body}</m:m>")
}

/// 包成 Word 的公式对象。块级用 `oMathPara`，行内用 `oMath`。
pub fn wrap(body: &str, display: bool) -> String {
    if display {
        format!(r#"<m:oMathPara><m:oMath>{body}</m:oMath></m:oMathPara>"#)
    } else {
        format!("<m:oMath>{body}</m:oMath>")
    }
}

/// 出现在 `document.xml` 根元素上的命名空间。docx-rs 不声明它，
/// 不补的话 Word 打开会报"内容有问题"。
pub const NAMESPACE: &str =
    r#"xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math""#;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fraction_has_num_and_den() {
        let omml = frac(&run("a", false), &run("b", false));
        assert!(omml.contains("<m:num>"));
        assert!(omml.contains("<m:den>"));
    }

    #[test]
    fn text_is_escaped() {
        assert!(run("a<b", false).contains("a&lt;b"));
    }

    #[test]
    fn matrix_pads_short_rows() {
        let omml = matrix(&[
            vec![run("a", false)],
            vec![run("c", false), run("d", false)],
        ]);
        assert_eq!(omml.matches("<m:mr>").count(), 2);
        assert_eq!(omml.matches("<m:e>").count(), 4);
    }
}

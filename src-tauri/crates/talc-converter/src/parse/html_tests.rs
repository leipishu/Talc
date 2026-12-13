//! `parse::html` 的行为测试。
//!
//! 单独成文件是因为 `html/` 已经按职责拆成三个模块：测试放在任何一个子模块里
//! 都只能看到它自己，放这里能同时用到标签解析、表格与清洗。

#![allow(clippy::unwrap_used)]

use super::html::*;

#[test]
fn tags_parse_both_cases() {
    let open = tag("<A HREF=\"x\">").unwrap();
    assert_eq!(open.name, "a");
    assert!(!open.closing);
    assert_eq!(attr(open.raw, "href"), Some("x"));
    assert!(tag("</b>").unwrap().closing);
    assert!(tag("<br/>").unwrap().self_closing);
    assert!(tag("plain").is_none());
}

#[test]
fn comments_and_scripts_are_recognised() {
    assert!(is_comment("<!-- x -->"));
    assert!(is_dangerous("<script>alert(1)</script>"));
    assert!(!is_dangerous("<b>"));
}

#[test]
fn entities_decode() {
    assert_eq!(decode("a &amp; b &lt;c&gt; &#65;"), "a & b <c> A");
}

#[test]
fn html_table_becomes_ir() {
    let raw = "<table><thead><tr><th>分组</th><th>项目</th></tr></thead>\
<tbody><tr><td>研发</td><td>后端</td></tr></tbody></table>";
    let table = table(raw).unwrap();
    assert_eq!(table.head.len(), 2);
    assert_eq!(table.rows.len(), 1);
    assert_eq!(crate::ir::flatten(&table.rows[0][1]), "后端");
}

#[test]
fn table_spans_layout() {
    let raw = "<table><thead><tr><th>分组</th><th>项目</th><th>Q1</th></tr></thead><tbody>\
<tr><td rowspan=\"2\">研发</td><td>后端</td><td>100</td></tr>\
<tr><td>前端</td><td>90</td></tr>\
<tr><td colspan=\"2\">合计</td><td>190</td></tr></tbody></table>";
    let table = table(raw).unwrap();
    // 表头 + 三行正文；`研发` 跨两行、`合计` 跨两列，被覆盖的位置是 None
    assert_eq!(table.rows.len(), 3);
    assert_eq!(table.spans[2][0], None);
    assert_eq!(table.spans[3][0].map(|span| span.colspan), Some(2));
    assert_eq!(table.spans[1][0].map(|span| span.rowspan), Some(2));
}

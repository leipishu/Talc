//! 解析行为测试。

use super::*;

fn body(tex: &str) -> String {
    convert(tex, false).omml
}

#[test]
fn fraction_and_scripts() {
    let omml = body(r"\frac{a}{b} + x^2 + y_i");
    assert!(omml.contains("<m:f>"));
    assert!(omml.contains("<m:sSup>"));
    assert!(omml.contains("<m:sSub>"));
}

#[test]
fn sum_gets_limits() {
    let omml = body(r"\sum_{i=1}^{n} i");
    assert!(omml.contains(r#"<m:chr m:val="∑"/>"#));
    assert!(omml.contains("<m:sub>"));
    assert!(omml.contains("<m:sup>"));
}

#[test]
fn sqrt_with_degree() {
    let omml = body(r"\sqrt[3]{x}");
    assert!(omml.contains("<m:deg>"));
    assert!(omml.contains("<m:e>"));
}

#[test]
fn matrix_has_rows() {
    let omml = body(r"\begin{pmatrix} a & b \\ c & d \end{pmatrix}");
    assert_eq!(omml.matches("<m:mr>").count(), 2);
}

#[test]
fn unknown_command_is_reported() {
    let converted = convert(r"\weirdcmd x", false);
    assert_eq!(converted.approximated, vec!["weirdcmd".to_string()]);
}

#[test]
fn text_group_is_plain() {
    let omml = body(r"\text{当 } x > 0");
    assert!(omml.contains("当"));
}

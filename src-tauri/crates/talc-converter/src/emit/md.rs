//! Markdown 直出：不重排、不格式化，只把换行归一成 LF。
//!
//! 这是"导出"里唯一一个不该有损的格式：用户拿它去别的工具里继续处理，
//! 任何自作主张的重排都是破坏。

pub fn render(text: &str) -> Vec<u8> {
    let normalized = text.replace("\r\n", "\n").replace('\r', "\n");
    let mut bytes = normalized.into_bytes();
    if !bytes.is_empty() && !bytes.ends_with(b"\n") {
        bytes.push(b'\n');
    }
    bytes
}

#[cfg(test)]
mod tests {
    #[test]
    fn normalizes_newlines_and_trailing_break() {
        let bytes = super::render("a\r\nb");
        assert_eq!(String::from_utf8_lossy(&bytes), "a\nb\n");
    }

    #[test]
    fn keeps_text_verbatim() {
        let source = "# 标题\n\n> [!TIP]\n> 保留标记\n";
        assert_eq!(String::from_utf8_lossy(&super::render(source)), source);
    }
}

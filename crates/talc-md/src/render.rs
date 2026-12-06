use pulldown_cmark::{html, Options, Parser};

/// Render markdown body to HTML.
///
/// Raw HTML is intentionally left in the stream: the caller decides whether to
/// keep it. Sanitisation lives in the desktop shell so the same renderer can be
/// reused for export where the destination is trusted.
pub fn render(body: &str) -> String {
    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    options.insert(Options::ENABLE_TASKLISTS);
    options.insert(Options::ENABLE_FOOTNOTES);

    let parser = Parser::new_ext(body, options);
    let mut output = String::with_capacity(body.len() * 3 / 2);
    html::push_html(&mut output, parser);
    output
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_heading_and_emphasis() {
        let html = render("## 标题\n\n**粗** 与 `代码`\n");
        assert!(html.contains("<h2>标题</h2>"));
        assert!(html.contains("<strong>粗</strong>"));
        assert!(html.contains("<code>代码</code>"));
    }

    #[test]
    fn renders_tables() {
        let html = render("| a | b |\n| - | - |\n| 1 | 2 |\n");
        assert!(html.contains("<table>"));
        assert!(html.contains("<td>1</td>"));
    }
}

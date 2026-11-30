/// The `---` block at the top of a document.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FrontMatter {
    pub present: bool,
    /// YAML between the delimiters, without the trailing newline.
    pub inner: String,
    /// Everything after the closing delimiter.
    pub body: String,
    /// Byte offset where the block ends.
    pub end: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FieldValue {
    Text(String),
    List(Vec<String>),
}

fn line_starts(src: &str) -> Vec<usize> {
    let mut starts = vec![0];
    for (index, byte) in src.bytes().enumerate() {
        if byte == b'\n' {
            starts.push(index + 1);
        }
    }
    starts
}

fn line_text<'a>(src: &'a str, starts: &[usize], index: usize) -> &'a str {
    let begin = starts[index];
    let end = starts.get(index + 1).copied().unwrap_or(src.len());
    src[begin..end].trim_end_matches(['\n', '\r'])
}

/// Detect the dominant newline so rewrites do not convert a CRLF file.
pub fn newline_of(src: &str) -> &'static str {
    if src.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    }
}

pub fn split(src: &str) -> FrontMatter {
    let absent = FrontMatter {
        present: false,
        inner: String::new(),
        body: src.to_string(),
        end: 0,
    };

    let starts = line_starts(src);
    if starts.len() < 3 || line_text(src, &starts, 0).trim() != "---" {
        return absent;
    }

    let close = (1..starts.len()).find(|index| line_text(src, &starts, *index).trim() == "---");
    let Some(close) = close else {
        return absent;
    };

    let inner = src[starts[1]..starts[close]]
        .trim_end_matches(['\n', '\r'])
        .to_string();
    let end = starts.get(close + 1).copied().unwrap_or(src.len());

    FrontMatter {
        present: true,
        inner,
        body: src[end..].to_string(),
        end,
    }
}

fn format_value(value: &FieldValue) -> String {
    match value {
        FieldValue::Text(text) => text.clone(),
        FieldValue::List(items) => format!("[{}]", items.join(", ")),
    }
}

/// Split `  key: value` into the `  key:` prefix and the separator that
/// followed the colon, so the original spacing is preserved.
fn match_entry<'a>(line: &'a str, key: &str) -> Option<(&'a str, &'a str)> {
    let trimmed = line.trim_start();
    let indent_len = line.len() - trimmed.len();
    let rest = trimmed.strip_prefix(key)?.strip_prefix(':')?;
    let separator = if rest.starts_with(' ') { " " } else { "" };
    Some((&line[..indent_len + key.len() + 1], separator))
}

pub fn patch(inner: &str, key: &str, value: &FieldValue, newline: &str) -> String {
    let mut lines: Vec<String> = inner.split(newline).map(str::to_string).collect();

    for line in lines.iter_mut() {
        if let Some((prefix, separator)) = match_entry(line, key) {
            *line = format!("{prefix}{separator}{}", format_value(value));
            return lines.join(newline);
        }
    }

    lines.push(format!("{key}: {}", format_value(value)));
    lines.join(newline)
}

/// Rewrite one field, or return the input unchanged when there is no front matter.
pub fn set_field(src: &str, key: &str, value: &FieldValue) -> String {
    let front = split(src);
    if !front.present {
        return src.to_string();
    }

    let newline = newline_of(src);
    let patched = patch(&front.inner, key, value, newline);
    format!("---{newline}{patched}{newline}---{newline}{}", front.body)
}

/// Flat `key: value` pairs, in file order. Values keep their raw text.
pub fn fields(inner: &str) -> Vec<(String, String)> {
    inner
        .lines()
        .filter_map(|line| {
            let (key, value) = line.split_once(':')?;
            let key = key.trim();
            if key.is_empty() || key.starts_with('#') || key.starts_with('-') {
                return None;
            }
            Some((key.to_string(), value.trim().to_string()))
        })
        .collect()
}

/// `[a, b]` → ["a", "b"], `a` → ["a"], quoted entries are unquoted.
pub fn list_value(raw: &str) -> Vec<String> {
    let inner = raw.trim().trim_start_matches('[').trim_end_matches(']');
    inner
        .split(',')
        .map(|item| item.trim().trim_matches(['"', '\'']).to_string())
        .filter(|item| !item.is_empty())
        .collect()
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    const DOC: &str = "---\ntitle: 标题\ntags: [a, b]\n# 保留这行注释\ndraft: false\n---\n\n正文\n";

    #[test]
    fn splits_block() {
        let front = split(DOC);
        assert!(front.present);
        assert_eq!(front.body, "\n正文\n");
        assert!(front.inner.contains("title: 标题"));
    }

    #[test]
    fn ignores_document_without_block() {
        assert!(!split("# 标题\n正文").present);
    }

    #[test]
    fn replaces_scalar_in_place() {
        let next = set_field(DOC, "title", &FieldValue::Text("新标题".into()));
        assert!(next.contains("title: 新标题"));
        assert!(next.contains("# 保留这行注释"));
        assert!(next.contains("tags: [a, b]"));
        assert!(next.ends_with("\n正文\n"));
    }

    #[test]
    fn replaces_list() {
        let next = set_field(
            DOC,
            "tags",
            &FieldValue::List(vec!["rust".into(), "tools".into()]),
        );
        assert!(next.contains("tags: [rust, tools]"));
    }

    #[test]
    fn appends_missing_field() {
        let next = set_field(DOC, "lastmod", &FieldValue::Text("2026-11-30 20:00".into()));
        assert!(next.contains("lastmod: 2026-11-30 20:00"));
        assert!(next.contains("# 保留这行注释"));
    }

    #[test]
    fn reads_fields_and_lists() {
        let front = split(DOC);
        let fields = fields(&front.inner);
        assert_eq!(fields[0].0, "title");
        assert_eq!(fields[0].1, "标题");
        assert_eq!(list_value("[a, b]"), vec!["a", "b"]);
        assert_eq!(list_value("solo"), vec!["solo"]);
    }

    #[test]
    fn keeps_crlf() {
        let crlf = "---\r\ntitle: x\r\n---\r\n\r\nbody\r\n";
        let next = set_field(crlf, "title", &FieldValue::Text("y".into()));
        assert!(next.contains("\r\n"));
        assert!(!next.contains("\n\n"));
    }
}

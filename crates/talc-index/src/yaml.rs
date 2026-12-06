//! 只读 front-matter 的极小子集：标量、行内列表、块列表。
//!
//! 索引不需要完整 YAML：它要的是 `title` / `aliases` / `tags` 三个键。
//! 引一个 YAML 库换不来什么，反而会把注释、锚点这些写回去时要保留的东西
//! 变成另一套语义。写回仍然走 `talc-md` 的最小补丁。

/// `key -> 值列表`。标量也装成长度 1 的列表，调用方不必分两种情况。
pub type Fields = Vec<(String, Vec<String>)>;

fn unquote(raw: &str) -> String {
    raw.trim()
        .trim_matches(|c| c == '"' || c == '\'')
        .trim()
        .to_string()
}

/// `[a, b]` 或 `a`；`[]` 是空列表。
fn inline_list(raw: &str) -> Vec<String> {
    let inner = raw.trim();
    let inner = inner
        .strip_prefix('[')
        .and_then(|rest| rest.strip_suffix(']'))
        .unwrap_or(inner);
    inner
        .split(',')
        .map(unquote)
        .filter(|item| !item.is_empty())
        .collect()
}

/// 解析 front-matter 的内层文本。缩进只认一层：索引不读嵌套对象。
pub fn parse(inner: &str) -> Fields {
    let mut out: Fields = Vec::new();
    // 当前键还没写完（`key:` 之后跟一串 `- item`）
    let mut open: Option<usize> = None;

    for line in inner.lines() {
        let trimmed = line.trim_end();
        if trimmed.trim().is_empty() || trimmed.trim_start().starts_with('#') {
            continue;
        }

        let indented = line.starts_with(' ') || line.starts_with('\t');
        if indented {
            let item = trimmed.trim_start();
            if let Some(at) = open {
                if let Some(rest) = item.strip_prefix('-') {
                    let value = unquote(rest);
                    if !value.is_empty() {
                        if let Some(entry) = out.get_mut(at) {
                            entry.1.push(value);
                        }
                    }
                    continue;
                }
            }
            // 嵌套对象之类的结构：跳过，别把它误当成键
            continue;
        }

        open = None;
        let Some((key, value)) = trimmed.split_once(':') else {
            continue;
        };
        let key = key.trim();
        if key.is_empty() {
            continue;
        }

        let value = value.trim();
        let items = if value.is_empty() {
            open = Some(out.len());
            Vec::new()
        } else {
            inline_list(value)
        };
        out.push((key.to_string(), items));
    }

    out
}

/// 按候选键取第一个非空值。`aliases` / `alias` 这种同义写法由调用方给。
pub fn pick<'a>(fields: &'a Fields, keys: &[&str]) -> Option<&'a Vec<String>> {
    for key in keys {
        if let Some((_, values)) = fields
            .iter()
            .find(|(name, _)| name.eq_ignore_ascii_case(key))
        {
            if !values.is_empty() {
                return Some(values);
            }
        }
    }
    None
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn reads_scalars_and_inline_lists() {
        let fields = parse("title: 标题\ntags: [a, b]\ndraft: false\n");
        assert_eq!(
            pick(&fields, &["title"]).unwrap(),
            &vec!["标题".to_string()]
        );
        assert_eq!(
            pick(&fields, &["tags"]).unwrap(),
            &vec!["a".to_string(), "b".to_string()]
        );
    }

    #[test]
    fn reads_block_lists() {
        let fields = parse("tags:\n  - 项目/设计\n  - rust\n");
        assert_eq!(
            pick(&fields, &["tags"]).unwrap(),
            &vec!["项目/设计".to_string(), "rust".to_string()]
        );
    }

    #[test]
    fn tolerates_quotes_and_comments() {
        let fields = parse("# 注释\ntitle: \"引号\"\nalias: '单引号'\n");
        assert_eq!(pick(&fields, &["title"]).unwrap()[0], "引号");
        assert_eq!(pick(&fields, &["alias"]).unwrap()[0], "单引号");
    }

    #[test]
    fn empty_value_is_an_empty_list() {
        let fields = parse("tags:\n");
        assert!(pick(&fields, &["tags"]).is_none());
    }
}

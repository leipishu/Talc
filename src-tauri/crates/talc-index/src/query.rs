//! 搜索查询的解析。语法与 Obsidian 对齐，但只实现 v1 需要的那几条：
//! `tag:` `path:` `file:` `section:` `line:` `task:` `"短语"` `-排除` `match-case`。

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Term {
    pub text: String,
    /// 带引号的短语：整段匹配，不拆词
    pub phrase: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Query {
    pub terms: Vec<Term>,
    pub negated: Vec<Term>,
    pub tags: Vec<String>,
    pub negated_tags: Vec<String>,
    pub paths: Vec<String>,
    pub files: Vec<String>,
    pub sections: Vec<String>,
    pub lines: Vec<usize>,
    /// `Some(false)` 只看未完成，`Some(true)` 只看已完成
    pub task: Option<bool>,
    pub match_case: bool,
}

impl Query {
    pub fn is_empty(&self) -> bool {
        self.terms.is_empty()
            && self.negated.is_empty()
            && self.tags.is_empty()
            && self.negated_tags.is_empty()
            && self.paths.is_empty()
            && self.files.is_empty()
            && self.sections.is_empty()
            && self.lines.is_empty()
            && self.task.is_none()
    }

    /// 有没有正向的文本条件。只有过滤器（或只有排除项）时，
    /// 一个匹配的文件算一条命中，不给逐行结果。
    pub fn has_terms(&self) -> bool {
        !self.terms.is_empty()
    }

    /// 匹配用的针：统一小写（ASCII 折叠），中文原样。
    pub fn needles(&self) -> Vec<String> {
        let fold = |text: &str| {
            if self.match_case {
                text.to_string()
            } else {
                text.to_ascii_lowercase()
            }
        };
        let mut out: Vec<String> = self.terms.iter().map(|term| fold(&term.text)).collect();
        out.sort_by_key(|item| std::cmp::Reverse(item.len()));
        out
    }
}

/// 按空白切词，引号里的空白不切。引号本身保留，解析时再判断短语。
fn tokenize(input: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    let mut quoted = false;

    for ch in input.chars() {
        match ch {
            '"' => {
                quoted = !quoted;
                current.push(ch);
            }
            c if c.is_whitespace() && !quoted => {
                if !current.is_empty() {
                    out.push(std::mem::take(&mut current));
                }
            }
            c => current.push(c),
        }
    }
    if !current.is_empty() {
        out.push(current);
    }
    out
}

fn unquote(raw: &str) -> (String, bool) {
    if raw.len() >= 2 && raw.starts_with('"') && raw.ends_with('"') {
        (raw[1..raw.len() - 1].to_string(), true)
    } else {
        (raw.to_string(), false)
    }
}

fn tag_of(raw: &str) -> String {
    raw.trim()
        .trim_start_matches('#')
        .trim_end_matches('/')
        .to_string()
}

/// 把 `key:value` 塞进对应的桶。返回 true 表示这一项已经被消费。
fn apply_filter(query: &mut Query, key: &str, value: &str, negated: bool) -> bool {
    let value = value.trim();
    if value.is_empty() {
        return false;
    }
    match key {
        "tag" => {
            if negated {
                query.negated_tags.push(tag_of(value));
            } else {
                query.tags.push(tag_of(value));
            }
        }
        "path" => query.paths.push(value.to_string()),
        "file" => query.files.push(value.to_string()),
        "section" => query.sections.push(value.to_string()),
        "line" => match value.parse::<usize>() {
            Ok(line) if line > 0 => query.lines.push(line),
            _ => return false,
        },
        "task" => {
            query.task = match value.to_ascii_lowercase().as_str() {
                "done" | "completed" | "x" => Some(true),
                "todo" | "open" | "unchecked" => Some(false),
                _ => return false,
            }
        }
        _ => return false,
    }
    true
}

pub fn parse(input: &str) -> Query {
    let mut query = Query::default();

    for token in tokenize(input) {
        if token.eq_ignore_ascii_case("match-case") {
            query.match_case = true;
            continue;
        }

        let (negated, body) = match token.strip_prefix('-') {
            Some(rest) if !rest.is_empty() => (true, rest),
            _ => (false, token.as_str()),
        };

        if let Some((key, value)) = body.split_once(':') {
            let key = key.to_ascii_lowercase();
            if apply_filter(&mut query, &key, value, negated) {
                continue;
            }
        }

        // `#标签` 直接写也算标签过滤
        if !negated && body.starts_with('#') && body.len() > 1 {
            query.tags.push(tag_of(body));
            continue;
        }

        let (text, phrase) = unquote(body);
        let text = text.trim().to_string();
        if text.is_empty() {
            continue;
        }
        let term = Term { text, phrase };
        if negated {
            query.negated.push(term);
        } else {
            query.terms.push(term);
        }
    }

    query
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn parses_filters_and_terms() {
        let query = parse("设计 tag:#项目/子 -path:归档 \"精确 短语\" line:12");
        assert_eq!(query.terms.len(), 2);
        assert!(query.terms[1].phrase);
        assert_eq!(query.tags, vec!["项目/子"]);
        assert_eq!(query.paths, vec!["归档"]);
        assert_eq!(query.lines, vec![12]);
    }

    #[test]
    fn parses_negation_and_task() {
        let query = parse("-tag:废弃 task:todo -临时");
        assert_eq!(query.negated_tags, vec!["废弃"]);
        assert_eq!(query.task, Some(false));
        assert_eq!(query.negated.len(), 1);
    }

    #[test]
    fn ignores_unknown_filters_as_terms() {
        let query = parse("unknown:value");
        assert_eq!(query.terms.len(), 1);
        assert_eq!(query.terms[0].text, "unknown:value");
    }

    #[test]
    fn empty_input_is_empty_query() {
        assert!(parse("   ").is_empty());
        assert!(!parse("a").is_empty());
        assert!(parse("a").has_terms());
    }
}

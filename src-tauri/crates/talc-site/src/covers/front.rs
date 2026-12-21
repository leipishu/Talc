//! frontmatter 标量取值：顶层 `key: value`、点分嵌套块（`cover.image`）与块列表第一项。
//!
//! 只读、不写回；与 `talc_md` 的平面字段表互补——封面字段常常是嵌套或列表形态。

fn clean_scalar(raw: &str) -> String {
    let trimmed = raw.trim();
    let unquoted = if trimmed.len() >= 2
        && ((trimmed.starts_with('"') && trimmed.ends_with('"'))
            || (trimmed.starts_with('\'') && trimmed.ends_with('\'')))
    {
        &trimmed[1..trimmed.len() - 1]
    } else {
        trimmed
    };
    let value = unquoted.trim();
    if matches!(value, "~" | "null" | "Null" | "NULL") {
        String::new()
    } else {
        value.to_string()
    }
}

fn indent_of(line: &str) -> usize {
    line.len() - line.trim_start().len()
}

/// `key: rest` → `Some(rest)`。键可带引号；`cover` 不会误命中 `coverImage`。
fn key_rest<'a>(trimmed: &'a str, key: &str) -> Option<&'a str> {
    let rest = if let Some(after) = trimmed.strip_prefix('"') {
        let (name, tail) = after.split_once('"')?;
        if name != key {
            return None;
        }
        tail.trim_start().strip_prefix(':')?
    } else {
        trimmed.strip_prefix(key)?.strip_prefix(':')?
    };
    Some(rest)
}

/// 块列表的第一个条目：`images:` 下面第一行 `- x`。
fn first_list_item(lines: &[&str], start: usize, parent_level: usize) -> Option<String> {
    for line in &lines[start..] {
        let trimmed = line.trim_start();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if indent_of(line) <= parent_level {
            return None;
        }
        let item = trimmed.strip_prefix('-')?;
        let value = clean_scalar(item);
        if !value.is_empty() {
            return Some(value);
        }
    }
    None
}

/// 在 `lines` 的 `level` 缩进层级上找 `parts` 路径指向的标量值。
fn lookup(lines: &[&str], parts: &[&str], level: usize) -> Option<String> {
    let (head, rest) = parts.split_first()?;
    let mut index = 0;
    while index < lines.len() {
        let line = lines[index];
        let trimmed = line.trim_start();
        let indent = indent_of(line);
        if trimmed.is_empty() || trimmed.starts_with('#') {
            index += 1;
            continue;
        }
        if indent < level {
            return None;
        }
        if indent > level {
            index += 1;
            continue;
        }
        let Some(raw) = key_rest(trimmed, head) else {
            index += 1;
            continue;
        };
        let value = clean_scalar(raw);
        if rest.is_empty() {
            if !value.is_empty() {
                return Some(value);
            }
            return first_list_item(lines, index + 1, level);
        }
        // 嵌套块：收集缩进更深的连续行，递归查剩余路径
        let mut end = index + 1;
        let mut block: Vec<&str> = Vec::new();
        while end < lines.len() {
            let candidate = lines[end];
            if candidate.trim().is_empty() {
                block.push(candidate);
                end += 1;
                continue;
            }
            if indent_of(candidate) <= level {
                break;
            }
            block.push(candidate);
            end += 1;
        }
        let child_level = block
            .iter()
            .filter(|line| !line.trim().is_empty())
            .map(|line| indent_of(line))
            .min()
            .unwrap_or(level + 1);
        if let Some(found) = lookup(&block, rest, child_level) {
            return Some(found);
        }
        index = end;
    }
    None
}

/// 取 frontmatter 里某个字段的标量值。先按原样找顶层键，再按点分路径找嵌套块；
/// 值为块列表时取第一项（`images: [- a]` 这类封面写法）。
pub(crate) fn front_value(inner: &str, key: &str) -> Option<String> {
    let lines: Vec<&str> = inner.lines().collect();
    if let Some(value) = lookup(&lines, &[key], 0) {
        let cleaned = clean_scalar(&value);
        if !cleaned.is_empty() {
            return Some(cleaned);
        }
    }
    let parts: Vec<&str> = key.split('.').collect();
    if parts.len() < 2 {
        return None;
    }
    let value = lookup(&lines, &parts, 0)?;
    let cleaned = clean_scalar(&value);
    (!cleaned.is_empty()).then_some(cleaned)
}

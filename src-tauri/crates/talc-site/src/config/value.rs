//! 逐行读值：把点分路径解析成「这个键在文件里长什么样」。
//!
//! 不做完整解析。一份配置里真正的结构（YAML 锚点与合并键、TOML 的数组表、
//! JS 的表达式与函数）用几十行代码是解析不对的，猜错比不猜更糟：界面上
//! 显示一个看似正确、实际不生效的值，比显示「这块请去编辑器里改」危险得多。
//!
//! 所以这里只回答两件事：
//! 1. 这个键有没有标量值；
//! 2. 如果它是一块结构，下面有哪些子键（给界面做摘要，不给 `{ … }` 这种符号）。

/// 一个键在文件里的样子。
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Value {
    /// 标量：`title: 我的博客`。
    Scalar(String),
    /// 列表：已经美化成 `a、b`；空列表保留 `[]`。
    List(String),
    /// 一块结构：只给子键名。`[]` 表示这一块是空的。
    Map(Vec<String>),
}

/// 摘要里最多列几个子键：再多也没有信息量，反而把卡片撑高。
const MAX_KEYS: usize = 6;

/// `key: value` / `key = value` / `"key": "value"` 三种写法都认。
fn scalar_line(line: &str, key: &str) -> Option<String> {
    let rest = line.strip_prefix('"').unwrap_or(line);
    let rest = rest.strip_prefix(key)?;
    let rest = rest.strip_prefix('"').unwrap_or(rest);
    let rest = rest.trim_start();
    let rest = rest.strip_prefix(':').or_else(|| rest.strip_prefix('='))?;

    let value = rest.trim();
    // YAML 行尾注释：`title: x # 说明`
    let value = value.split(" #").next().unwrap_or(value).trim();
    let value = value.trim_end_matches(',').trim();
    let value = value.trim_matches('"').trim_matches('\'').trim();

    if value.is_empty() {
        None
    } else {
        Some(value.to_string())
    }
}

pub(crate) fn indent_of(line: &str) -> usize {
    line.len() - line.trim_start().len()
}

/// `params:` / `[params]` / `"params": {` 都算块头。
pub(crate) fn is_block_header(line: &str, key: &str) -> bool {
    let trimmed = line.trim();

    if let Some(head) = trimmed.strip_suffix(':') {
        if head.trim() == key {
            return true;
        }
    }
    if let Some(head) = trimmed.strip_suffix('{') {
        if head.trim().trim_end_matches(':').trim().trim_matches('"') == key {
            return true;
        }
    }
    // TOML 的表头可以带点：`[markup.goldmark]` 这一段叫 goldmark
    if trimmed.starts_with('[') && trimmed.ends_with(']') {
        let inner = &trimmed[1..trimmed.len() - 1];
        return inner
            .split('.')
            .next_back()
            .map(|last| last.trim() == key)
            .unwrap_or(false);
    }
    false
}

/// 同一个键可能在多处出现（`themeConfig.navbar.title` 与站点 `title`）。
/// 取缩进最浅的那一处：TS 配置整体缩进两格，嵌套的键一定更深。
fn shallowest<'a>(lines: impl Iterator<Item = &'a str>, key: &str) -> Option<String> {
    let mut best: Option<(usize, String)> = None;
    for line in lines {
        let trimmed = line.trim_start();
        let indent = line.len() - trimmed.len();
        let Some(value) = scalar_line(trimmed, key) else {
            continue;
        };
        if best.as_ref().map(|(at, _)| indent < *at).unwrap_or(true) {
            best = Some((indent, value));
        }
    }
    best.map(|(_, value)| value)
}

/// 块的位置：块头下一行开始，块头的缩进作为边界。
fn block_at(lines: &[&str], head: &str) -> Option<(usize, usize)> {
    lines.iter().enumerate().find_map(|(index, line)| {
        let trimmed = line.trim_start();
        is_block_header(trimmed, head).then(|| (index + 1, line.len() - trimmed.len()))
    })
}

/// 一行里的键名：`author: x` → `author`，`"label": "x"` → `label`。
fn key_name(line: &str) -> Option<String> {
    let name = line
        .split([':', '='])
        .next()
        .unwrap_or("")
        .trim()
        .trim_matches('"')
        .to_string();
    (!name.is_empty()).then_some(name)
}

/// 块里的直接子键：只看缩进最浅的那一层，更深的属于子块。
/// `- ` 开头的列表项不算键。
fn block_keys(lines: &[&str], base: usize) -> Vec<String> {
    let mut keys: Vec<String> = Vec::new();
    let mut level: Option<usize> = None;
    for line in lines {
        let trimmed = line.trim_start();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        // 缩进回到父层，说明这个块已经结束
        if indent_of(line) <= base {
            break;
        }
        if trimmed.starts_with('-') {
            continue;
        }
        let indent = indent_of(line);
        if indent != *level.get_or_insert(indent) {
            continue;
        }
        if let Some(name) = key_name(trimmed) {
            if !keys.contains(&name) {
                keys.push(name);
            }
        }
        if keys.len() >= MAX_KEYS {
            break;
        }
    }
    keys
}

/// 顶层键名。TOML 的 `[markup.goldmark]` 取第一段：`markup` 才是顶层键。
fn top_name(trimmed: &str) -> Option<String> {
    if trimmed.starts_with('[') && trimmed.ends_with(']') {
        let inner = trimmed.trim_start_matches('[').trim_end_matches(']');
        let head = inner.split('.').next().unwrap_or(inner).trim();
        return (!head.is_empty()).then(|| head.to_string());
    }
    key_name(trimmed)
}

/// 整份文件的顶层键，按出现顺序去重。
pub(crate) fn top_keys(text: &str) -> Vec<String> {
    let mut keys: Vec<String> = Vec::new();
    for line in text.lines() {
        let trimmed = line.trim_start();
        if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with('-') {
            continue;
        }
        if indent_of(line) > 0 {
            continue;
        }
        if let Some(name) = top_name(trimmed) {
            if !keys.contains(&name) {
                keys.push(name);
            }
        }
    }
    keys
}

/// 整个文件就是一个块（`config/_default/menus.yaml`）：摘要只列前几个顶层键。
pub(crate) fn file_keys(text: &str) -> Vec<String> {
    let mut keys = top_keys(text);
    keys.truncate(MAX_KEYS);
    keys
}

/// 显示用的值：列表拆成 `a、b`，其余原样。
///
/// 之前把 `["a","b"]` 原样显示出来，卡片里挤成一行看不出是什么。
fn pretty(value: &str) -> String {
    let trimmed = value.trim();
    if !(trimmed.starts_with('[') && trimmed.ends_with(']')) {
        return trimmed.to_string();
    }

    let inner = trimmed.trim_start_matches('[').trim_end_matches(']').trim();
    if inner.is_empty() {
        return trimmed.to_string();
    }
    inner
        .split(',')
        .map(|item| item.trim().trim_matches('"').trim_matches('\''))
        .filter(|item| !item.is_empty())
        .collect::<Vec<&str>>()
        .join("、")
}

fn is_list(value: &str) -> bool {
    value.starts_with('[') && value.ends_with(']')
}

/// 列表里只有标量（`[a, b]`）才算"一行能改的值"。
/// 列表里放对象（`[{ text: "指南", link: "/guide/" }]`）是结构：拆成 `a、b`
/// 再拼回去必然写坏，界面上不给输入框。
fn flat_list(value: &str) -> bool {
    let inner = value.trim().trim_start_matches('[').trim_end_matches(']');
    !inner.contains('{') && !inner.contains('[')
}

/// 块里的列表项（`- a` / `- b`）。只看最浅那一层的 `- ` 行；
/// 更深的行属于上一个条目（列表里放对象时的字段）。
fn block_items(lines: &[&str], base: usize) -> Vec<String> {
    let mut out = Vec::new();
    let mut level: Option<usize> = None;
    for line in lines {
        let trimmed = line.trim_start();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if indent_of(line) <= base {
            break;
        }
        let indent = indent_of(line);
        if let Some(item) = trimmed.strip_prefix('-') {
            if indent != *level.get_or_insert(indent) {
                continue;
            }
            let item = item.trim().trim_matches('"').trim_matches('\'');
            if !item.is_empty() {
                out.push(item.to_string());
            }
        }
        if out.len() >= MAX_KEYS {
            break;
        }
    }
    out
}

/// 一个键读出来的结果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Found {
    pub value: Value,
    /// 值写在同一行里（`title: x`）。行级补丁改得动它；
    /// 块形式（`tags:` 下面一串 `- x`）改不动，界面据此不给输入框。
    pub inline: bool,
}

impl Found {
    pub(crate) fn inline(value: Value) -> Self {
        Self {
            value,
            inline: true,
        }
    }

    pub(crate) fn block(keys: Vec<String>) -> Self {
        Self {
            value: Value::Map(keys),
            inline: false,
        }
    }
}

/// 按点分路径逐层往下找。层数不限：`markup.goldmark.renderer.unsafe` 也能读到。
///
/// 每一层都先看有没有标量（`title: x`），再看是不是块头（`params:` / `[params]` /
/// `"params": {`）。块内只保留缩进更深的行，下一层在缩小后的窗口里继续找。
///
/// 单行对象（`sidebar: { "/guide/": [] }`）只标成「块」，不拆子键：括号里的
/// 内容可能嵌着模板字符串与函数调用，按逗号切一定会在某个真实配置上切错。
fn resolve(lines: &[&str], parts: &[&str]) -> Option<Found> {
    let (head, rest) = parts.split_first()?;

    if let Some(value) = shallowest(lines.iter().copied(), head) {
        // `{` 开头是一块结构；`[` 单独一个字符是换行写的流式列表
        let inline_block = value.starts_with('{') || value == "[";
        if rest.is_empty() {
            if inline_block {
                return Some(Found::block(Vec::new()));
            }
            if is_list(&value) {
                return Some(Found::inline(if flat_list(&value) {
                    Value::List(pretty(&value))
                } else {
                    Value::Map(Vec::new())
                }));
            }
            return Some(Found::inline(Value::Scalar(value)));
        }
        // 值是标量，下面没有东西可找
        if !inline_block {
            return None;
        }
    }

    let (start, base) = block_at(lines, head)?;
    let body: Vec<&str> = lines[start..]
        .iter()
        .take_while(|line| line.trim().is_empty() || indent_of(line) > base)
        .copied()
        .collect();

    // 只有块头、下面什么都没有：算没设置，别报成"空结构"
    if !body.iter().any(|line| !line.trim().is_empty()) {
        return None;
    }

    if rest.is_empty() {
        let keys = block_keys(&body, base);
        if !keys.is_empty() {
            return Some(Found::block(keys));
        }
        let items = block_items(&body, base);
        if !items.is_empty() {
            // 块列表：读得出内容，但行级补丁改不动（要跨行替换）
            return Some(Found {
                value: Value::List(items.join("、")),
                inline: false,
            });
        }
        return Some(Found::block(Vec::new()));
    }
    resolve(&body, rest)
}

/// 一个键在文本里的完整样子。
pub(crate) fn read_at(text: &str, key: &str) -> Option<Found> {
    let lines: Vec<&str> = text.lines().collect();
    let parts: Vec<&str> = key.split('.').collect();
    resolve(&lines, &parts)
}

/// 只要标量 / 列表的文本。块返回 `None`——块没有"一个值"可显示。
pub(crate) fn value_at(text: &str, key: &str) -> Option<String> {
    match read_at(text, key)?.value {
        Value::Scalar(value) | Value::List(value) => Some(value),
        Value::Map(_) => None,
    }
}

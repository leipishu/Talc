//! VitePress / VuePress 风格的 `::: kind [标题]` 容器解析。
//!
//! 与 `src/doc/containers.ts` 的 `scanContainers` / `containerOpen` / `isContainerClose`
//! 对齐：忽略围栏代码块里的同名行、未闭合不认、类型别名归一、保留自定义标题。
//! 这里先把容器段从原文里"挖"出来，容器内部再交给普通 Markdown 解析，
//! 因此容器里可以正常嵌套列表、引用、提示块、代码块等。

use crate::api::RenderedAsset;
use crate::ir::{Block, ContainerKind};

use super::parse_pulldown;

/// 按容器边界切分正文，递归解析：普通段交给 pulldown，容器段解析内部块。
pub(super) fn parse_with_containers(body: &str, assets: &[RenderedAsset]) -> Vec<Block> {
    let spans = scan(body);
    if spans.is_empty() {
        return parse_pulldown(body, assets);
    }
    let mut out = Vec::new();
    for segment in segments(body, &spans) {
        match segment {
            Ok(plain) => out.extend(parse_pulldown(&plain, assets)),
            Err(span) => {
                let inner = inner(body, &span);
                out.push(Block::Container {
                    kind: span.kind,
                    title: span.title,
                    blocks: parse_with_containers(&inner, assets),
                });
            }
        }
    }
    out
}

/// 一段容器在原文中的行区间（1 起始）与元信息。
pub(super) struct ContainerSpan {
    pub kind: ContainerKind,
    pub title: Option<String>,
    pub open_line: usize,
    pub close_line: usize,
}

/// 已知容器类型与别名，大小写不敏感。
fn kind_of(word: &str) -> Option<ContainerKind> {
    match word.to_ascii_lowercase().as_str() {
        "tip" | "hint" => Some(ContainerKind::Tip),
        "info" | "note" | "important" => Some(ContainerKind::Info),
        "warning" | "warn" => Some(ContainerKind::Warning),
        "danger" | "error" | "caution" => Some(ContainerKind::Danger),
        "details" => Some(ContainerKind::Details),
        _ => None,
    }
}

/// 去掉至多 3 个前导空格（与 `src/doc/containers.ts` 的 `^\s{0,3}` 对齐）。
fn strip_indent(line: &str) -> Option<&str> {
    let spaces = line.bytes().take_while(|&b| b == b' ').count();
    (spaces <= 3).then(|| &line[spaces..])
}

/// 识别 `::: tip [标题]` 起始行。
fn open_line(line: &str) -> Option<(ContainerKind, Option<String>)> {
    let rest = strip_indent(line)?.trim_start();
    let marker = rest.strip_prefix(":::")?.trim_start();
    let mut parts = marker.splitn(2, char::is_whitespace);
    let word = parts.next()?.trim();
    if word.is_empty() {
        return None;
    }
    let kind = kind_of(word)?;
    let title = parts
        .next()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned);
    Some((kind, title))
}

fn is_close(line: &str) -> bool {
    strip_indent(line)
        .map(|rest| rest.trim() == ":::")
        .unwrap_or(false)
}

fn fence_open(line: &str) -> Option<(char, usize)> {
    let trimmed = line.trim_start_matches([' ', '\t']);
    let rest = trimmed.trim_start();
    let ch = rest.chars().next()?;
    if ch != '`' && ch != '~' {
        return None;
    }
    let len = rest.chars().take_while(|&c| c == ch).count();
    (len >= 3).then_some((ch, len))
}

fn fence_close(line: &str, fence: (char, usize)) -> bool {
    let trimmed = line.trim_start_matches([' ', '\t']);
    let rest = trimmed.trim_start();
    let len = rest.chars().take_while(|&c| c == fence.0).count();
    len >= fence.1 && rest[len..].trim().is_empty()
}

/// 扫描整篇文档里的闭合容器块。
pub(super) fn scan(body: &str) -> Vec<ContainerSpan> {
    let lines: Vec<&str> = body.lines().collect();
    let mut out = Vec::new();
    let mut number = 1;
    let mut fence: Option<(char, usize)> = None;

    while number <= lines.len() {
        let text = lines[number - 1];
        if let Some(open) = fence {
            if fence_close(text, open) {
                fence = None;
            }
            number += 1;
            continue;
        }
        if let Some(open) = fence_open(text) {
            fence = Some(open);
            number += 1;
            continue;
        }
        if let Some((kind, title)) = open_line(text) {
            // 从下一行找配对的闭合行，同样跳过围栏代码块
            let mut inner_fence: Option<(char, usize)> = None;
            let mut close = 0;
            for n in number + 1..=lines.len() {
                let candidate = lines[n - 1];
                if let Some(open) = inner_fence {
                    if fence_close(candidate, open) {
                        inner_fence = None;
                    }
                    continue;
                }
                if let Some(open) = fence_open(candidate) {
                    inner_fence = Some(open);
                    continue;
                }
                if is_close(candidate) {
                    close = n;
                    break;
                }
            }
            if close > 0 {
                out.push(ContainerSpan {
                    kind,
                    title,
                    open_line: number,
                    close_line: close,
                });
                number = close + 1;
                continue;
            }
        }
        number += 1;
    }
    out
}

/// 取一段行区间（1 起始，含两端）拼成的文本。
fn slice_lines(lines: &[&str], from: usize, to: usize) -> String {
    if from > to || to > lines.len() || from == 0 {
        return String::new();
    }
    let mut out = String::new();
    for line in &lines[from - 1..to] {
        out.push_str(line);
        out.push('\n');
    }
    out
}

/// 取容器内部的正文（开行与闭行之间）。
pub(super) fn inner(body: &str, span: &ContainerSpan) -> String {
    let lines: Vec<&str> = body.lines().collect();
    slice_lines(&lines, span.open_line + 1, span.close_line - 1)
}

/// 按容器边界把正文切成交替的「普通段」与「容器段」。
/// 普通段交给现有 Markdown 解析，容器段递归解析内部正文。
pub(super) fn segments(
    body: &str,
    containers: &[ContainerSpan],
) -> Vec<Result<String, ContainerSpan>> {
    let lines: Vec<&str> = body.lines().collect();
    let mut out = Vec::new();
    let mut cursor = 1;
    for span in containers {
        if cursor < span.open_line {
            out.push(Ok(slice_lines(&lines, cursor, span.open_line - 1)));
        }
        out.push(Err(ContainerSpan {
            kind: span.kind,
            title: span.title.clone(),
            open_line: span.open_line,
            close_line: span.close_line,
        }));
        cursor = span.close_line + 1;
    }
    if cursor <= lines.len() {
        out.push(Ok(slice_lines(&lines, cursor, lines.len())));
    }
    out
}

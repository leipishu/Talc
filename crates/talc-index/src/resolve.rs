//! 链接解析。顺序与 Obsidian 一致，避免"同一个链接在两处指向不同文件"。
//!
//! 1. 相对当前文件的确切路径
//! 2. 库根起算的确切路径
//! 3. 唯一 basename
//! 4. 别名
//! 5. 多义时取路径最短者（并在候选里保留其余，供补全展示）

use std::collections::HashMap;

use crate::parse;

/// 索引里现成的几张查找表。解析只读它们，不碰文件系统。
pub struct Lookups<'a> {
    /// 小写相对路径 -> 原样相对路径
    pub by_path: &'a HashMap<String, String>,
    /// 小写 basename（不含扩展名）-> 路径
    pub by_name: &'a HashMap<String, Vec<String>>,
    /// 小写别名 -> 路径
    pub by_alias: &'a HashMap<String, Vec<String>>,
    /// 小写文件名（含扩展名，含附件）-> 路径
    pub by_file: &'a HashMap<String, Vec<String>>,
}

pub fn dir_of(path: &str) -> &str {
    match path.rfind('/') {
        Some(at) => &path[..at],
        None => "",
    }
}

fn join_rel(dir: &str, target: &str) -> String {
    let mut parts: Vec<&str> = Vec::new();
    for part in dir.split('/') {
        if !part.is_empty() && part != "." {
            parts.push(part);
        }
    }
    for part in target.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            other => parts.push(other),
        }
    }
    parts.join("/")
}

fn with_ext(path: &str) -> String {
    if parse::is_markdown(path) {
        path.to_string()
    } else {
        format!("{path}.md")
    }
}

fn lookup_path(lookups: &Lookups, candidate: &str) -> Option<String> {
    let key = with_ext(candidate).to_lowercase();
    lookups.by_path.get(&key).cloned()
}

/// 多义时取"最短"的那个：段数最少，其次字符串最短，最后按字典序固定下来。
fn shortest(paths: &[String]) -> Option<String> {
    paths
        .iter()
        .min_by(|a, b| {
            let depth = a.matches('/').count().cmp(&b.matches('/').count());
            depth
                .then_with(|| a.len().cmp(&b.len()))
                .then_with(|| a.cmp(b))
        })
        .cloned()
}

pub fn resolve(lookups: &Lookups, from: &str, target: &str) -> Option<String> {
    let raw = target.trim();
    // `[[#本文标题]]` 指向自己
    if raw.is_empty() {
        return Some(from.to_string());
    }

    let cleaned = raw.replace('\\', "/");
    let cleaned = cleaned.trim_start_matches("./");

    if let Some(found) = lookup_path(lookups, &join_rel(dir_of(from), cleaned)) {
        return Some(found);
    }
    if let Some(found) = lookup_path(lookups, &join_rel("", cleaned)) {
        return Some(found);
    }

    let name = parse::stem(cleaned).to_lowercase();
    if let Some(found) = lookups.by_name.get(&name).and_then(|paths| shortest(paths)) {
        return Some(found);
    }

    if let Some(found) = lookups
        .by_alias
        .get(&name)
        .and_then(|paths| shortest(paths))
    {
        return Some(found);
    }

    // 附件：`![[图.png]]` 走文件名匹配，不参与笔记链接的别名规则
    if !parse::is_markdown(cleaned) {
        let file = cleaned.rsplit('/').next().unwrap_or(cleaned).to_lowercase();
        if let Some(found) = lookups.by_file.get(&file).and_then(|paths| shortest(paths)) {
            return Some(found);
        }
    }

    None
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    type Tables = (
        HashMap<String, String>,
        HashMap<String, Vec<String>>,
        HashMap<String, Vec<String>>,
        HashMap<String, Vec<String>>,
    );

    fn lookups() -> Tables {
        let mut by_path = HashMap::new();
        let mut by_name: HashMap<String, Vec<String>> = HashMap::new();
        let mut by_alias = HashMap::new();
        let mut by_file: HashMap<String, Vec<String>> = HashMap::new();

        for path in ["笔记.md", "项目/设计.md", "归档/设计.md", "附件/图.png"] {
            by_path.insert(path.to_lowercase(), path.to_string());
            let name = parse::stem(path).to_lowercase();
            by_name.entry(name).or_default().push(path.to_string());
            let file = path.rsplit('/').next().unwrap_or(path).to_lowercase();
            by_file.entry(file).or_default().push(path.to_string());
        }
        by_alias.insert("别名".to_string(), vec!["笔记.md".to_string()]);
        (by_path, by_name, by_alias, by_file)
    }

    fn with_lookups(run: impl FnOnce(&Lookups)) {
        let (by_path, by_name, by_alias, by_file) = lookups();
        run(&Lookups {
            by_path: &by_path,
            by_name: &by_name,
            by_alias: &by_alias,
            by_file: &by_file,
        });
    }

    #[test]
    fn resolves_root_and_relative_paths() {
        with_lookups(|look| {
            assert_eq!(resolve(look, "x.md", "笔记").as_deref(), Some("笔记.md"));
            assert_eq!(
                resolve(look, "项目/a.md", "设计").as_deref(),
                Some("项目/设计.md")
            );
            assert_eq!(
                resolve(look, "x.md", "项目/设计").as_deref(),
                Some("项目/设计.md")
            );
        });
    }

    #[test]
    fn prefers_relative_then_shortest_duplicate() {
        with_lookups(|look| {
            // 同名两处、路径一样长：按字典序固定下来，结果可复现
            assert_eq!(
                resolve(look, "x.md", "设计").as_deref(),
                Some("归档/设计.md")
            );
            // 相对路径优先于 basename
            assert_eq!(
                resolve(look, "归档/a.md", "设计").as_deref(),
                Some("归档/设计.md")
            );
        });
    }

    #[test]
    fn resolves_aliases_and_attachments() {
        with_lookups(|look| {
            assert_eq!(resolve(look, "x.md", "别名").as_deref(), Some("笔记.md"));
            assert_eq!(
                resolve(look, "x.md", "图.png").as_deref(),
                Some("附件/图.png")
            );
            assert_eq!(resolve(look, "x.md", "不存在的").as_deref(), None);
        });
    }

    #[test]
    fn empty_target_points_at_itself() {
        with_lookups(|look| {
            assert_eq!(resolve(look, "笔记.md", "").as_deref(), Some("笔记.md"));
        });
    }
}

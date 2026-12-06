//! 命令面板的匹配与排序。
//!
//! 对应 `src/notes/palette/fuzzy.ts` 与 `src/notes/palette/items.ts`：
//! 模糊匹配（子序列命中，按连续/词首/位置加权）、笔记排名（标题 > 别名 > 路径）、
//! 空查询先给最近打开、命令按使用次数加权。渲染与 i18n 文案留在界面层。

use std::collections::BTreeMap;

use crate::mode_session::ModeId;

/// 笔记结果的上限：面板本身只展示这么多，多算没有意义。
pub const NOTE_LIMIT: usize = 40;
/// 空查询时"最近打开"至少凑够这么多条，不够再按文件名补齐。
pub const INITIAL_FILL: usize = 12;
/// 命令使用次数的上限：避免长期使用后一个命令永远霸榜。
pub const USAGE_CAP: u32 = 50;

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteBrief {
    pub path: String,
    pub title: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    #[serde(default)]
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct FuzzyHit {
    pub score: f64,
    /// 命中的字符下标，用来在列表里加粗。
    pub at: Vec<usize>,
}

fn is_word_start(prev: Option<&char>) -> bool {
    match prev {
        None => true,
        Some(prev) => prev.is_whitespace() || matches!(prev, '/' | '\\' | '_' | '.' | '-'),
    }
}

pub fn fuzzy(text: &str, query: &str) -> Option<FuzzyHit> {
    let needle: Vec<char> = query.trim().to_lowercase().chars().collect();
    if needle.is_empty() {
        return Some(FuzzyHit {
            score: 0.0,
            at: Vec::new(),
        });
    }

    let haystack: Vec<char> = text.to_lowercase().chars().collect();
    let mut at = Vec::with_capacity(needle.len());
    let mut cursor = 0usize;
    let mut score = 0.0f64;
    let mut last: Option<usize> = None;

    for needle_char in &needle {
        if *needle_char == ' ' {
            continue;
        }
        let found = haystack[cursor..]
            .iter()
            .position(|item| item == needle_char)
            .map(|offset| cursor + offset)?;

        // 连续命中比跳着命中更像"用户想找的那个"
        score += if last == Some(found.wrapping_sub(1)) {
            3.0
        } else {
            1.0
        };
        // 词首（开头、空格后、分隔符后）额外加分
        if is_word_start(found.checked_sub(1).and_then(|index| haystack.get(index))) {
            score += 2.0;
        }
        // 越靠前越好
        score += (4.0 - (found / 8) as f64).max(0.0);

        at.push(found);
        last = Some(found);
        cursor = found + 1;
    }

    // 完全相等 / 前缀命中的压过零散命中
    let lowered: String = haystack.iter().collect();
    let needle_text: String = needle.iter().collect();
    if lowered == needle_text {
        score += 12.0;
    } else if lowered.starts_with(&needle_text) {
        score += 6.0;
    }

    Some(FuzzyHit { score, at })
}

/// 标题 > 别名 > 路径。三个都试一遍，取最高分。
pub fn best_score(title: &str, aliases: &[String], path: &str, query: &str) -> Option<f64> {
    let mut best: Option<f64> = None;
    let mut consider = |value: &str, weight: f64| {
        if let Some(hit) = fuzzy(value, query) {
            let score = hit.score * weight;
            let wins = match best {
                None => true,
                Some(current) => score > current,
            };
            if wins {
                best = Some(score);
            }
        }
    };

    consider(title, 1.0);
    for alias in aliases {
        consider(alias, 0.9);
    }
    consider(path, 0.6);
    best
}

/// 笔记排名：`#tag` 查询走标签命中，其余走模糊匹配。
pub fn rank_notes(notes: &[NoteBrief], needle: &str) -> Vec<usize> {
    if needle.is_empty() {
        return (0..notes.len()).collect();
    }

    if let Some(tag) = needle.strip_prefix('#') {
        let tag = tag.to_lowercase();
        return notes
            .iter()
            .enumerate()
            .filter(|(_, note)| {
                note.tags.iter().any(|item| {
                    let lower = item.to_lowercase();
                    lower == tag || lower.starts_with(&format!("{tag}/"))
                })
            })
            .map(|(index, _)| index)
            .take(NOTE_LIMIT)
            .collect();
    }

    let mut scored: Vec<(usize, f64)> = notes
        .iter()
        .enumerate()
        .filter_map(|(index, note)| {
            best_score(&note.title, &note.aliases, &note.path, needle).map(|score| (index, score))
        })
        .collect();
    scored.sort_by(|left, right| {
        right
            .1
            .partial_cmp(&left.1)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    scored
        .into_iter()
        .take(NOTE_LIMIT)
        .map(|(index, _)| index)
        .collect()
}

/// 空查询先给"最近打开"，不够再按文件名补齐——打开面板就能回上一篇。
pub fn initial_notes(notes: &[NoteBrief], order: &[String]) -> Vec<usize> {
    let by_path: BTreeMap<&str, usize> = notes
        .iter()
        .enumerate()
        .map(|(index, note)| (note.path.as_str(), index))
        .collect();

    let mut picked: Vec<usize> = Vec::new();
    for path in order.iter().take(20) {
        if let Some(index) = by_path.get(path.as_str()) {
            picked.push(*index);
        }
    }
    if picked.len() >= INITIAL_FILL {
        return picked;
    }

    for (index, note) in notes.iter().enumerate() {
        if picked.len() >= INITIAL_FILL {
            break;
        }
        if !order.contains(&note.path) {
            picked.push(index);
        }
    }
    picked
}

/// 一道可排序的命令：面板只关心 id 与用于匹配的文本。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommandEntry {
    pub id: String,
    pub label: String,
    pub detail: String,
}

/// 命令排名：空查询按使用次数降序（稳定，同分保持命令表顺序），
/// 有查询时模糊分 + 使用次数，且不允许"完全不匹配"的命令冒出来。
pub fn rank_commands(
    commands: &[CommandEntry],
    needle: &str,
    usage: &BTreeMap<String, u32>,
) -> Vec<String> {
    let used = |id: &str| usage.get(id).copied().unwrap_or(0);

    if needle.is_empty() {
        let mut ordered: Vec<&CommandEntry> = commands.iter().collect();
        ordered.sort_by_key(|command| std::cmp::Reverse(used(&command.id)));
        return ordered
            .into_iter()
            .map(|command| command.id.clone())
            .collect();
    }

    let mut scored: Vec<(&CommandEntry, f64)> = commands
        .iter()
        .filter_map(|command| {
            best_score(&command.label, &[], &command.detail, needle)
                .map(|score| (command, score + f64::from(used(&command.id))))
        })
        .collect();
    scored.sort_by(|left, right| {
        right
            .1
            .partial_cmp(&left.1)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    scored
        .into_iter()
        .map(|(command, _)| command.id.clone())
        .collect()
}

/// 用一次命令：计数 +1，封顶 [`USAGE_CAP`]。
pub fn bump_usage(usage: &mut BTreeMap<String, u32>, id: &str) {
    let entry = usage.entry(id.to_string()).or_insert(0);
    *entry = (*entry + 1).min(USAGE_CAP);
}

/// 命令使用次数按库/模式各存一份，键沿用原样。
pub fn usage_key(mode: ModeId) -> &'static str {
    match mode {
        ModeId::Blog => "talc.blog.commands.v1",
        ModeId::Notes => "talc.notes.commands.v1",
        ModeId::Simple => "talc.simple.commands.v1",
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]
mod tests {
    use super::*;
    use serde_json::json;

    fn note(path: &str, title: &str) -> NoteBrief {
        NoteBrief {
            path: path.into(),
            title: title.into(),
            aliases: Vec::new(),
            tags: Vec::new(),
        }
    }

    #[test]
    fn fuzzy_requires_a_subsequence() {
        assert!(fuzzy("设计笔记", "设计").is_some());
        assert!(fuzzy("设计笔记", "计设").is_none());
        assert!(fuzzy("anything", "  ").is_some(), "空查询匹配一切");
    }

    #[test]
    fn fuzzy_rewards_contiguous_and_word_start_hits() {
        let contiguous = fuzzy("design", "des").unwrap().score;
        let scattered = fuzzy("d_e_s_ign", "des").unwrap().score;
        assert!(contiguous > scattered, "连续命中应高于跳着命中");

        let at_start = fuzzy("notes/app", "notes").unwrap().score;
        let mid = fuzzy("xxnotes", "notes").unwrap().score;
        assert!(at_start > mid);
    }

    #[test]
    fn fuzzy_prefers_exact_and_prefix_matches() {
        let exact = fuzzy("talc", "talc").unwrap().score;
        let prefix = fuzzy("talc notes", "talc").unwrap().score;
        let scattered = fuzzy("t_a_l_c", "talc").unwrap().score;
        assert!(exact > prefix);
        assert!(prefix > scattered);
    }

    #[test]
    fn best_score_weights_title_over_path() {
        let aliases = vec!["project".to_string()];
        let by_title = best_score("project", &[], "docs/x.md", "proj").unwrap();
        let by_path = best_score("other", &[], "project/x.md", "proj").unwrap();
        assert!(by_title > by_path, "标题权重应高于路径");

        let by_alias = best_score("other", &aliases, "docs/x.md", "proj").unwrap();
        assert!(by_title > by_alias, "标题权重应高于别名");
    }

    #[test]
    fn rank_notes_orders_by_score_and_caps_the_result() {
        let notes: Vec<NoteBrief> = (0..50)
            .map(|index| note(&format!("/v/n{index}.md"), &format!("note {index}")))
            .collect();
        let ranked = rank_notes(&notes, "note");
        assert_eq!(ranked.len(), NOTE_LIMIT, "结果不超过面板上限");

        let specific = vec![note("/v/a.md", "会议纪要"), note("/v/b.md", "设计笔记")];
        let ranked = rank_notes(&specific, "设计");
        assert_eq!(ranked, vec![1], "只有命中的笔记出现");
    }

    #[test]
    fn rank_notes_supports_tag_queries() {
        let mut first = note("/v/a.md", "a");
        first.tags = vec!["project/talc".into()];
        let mut second = note("/v/b.md", "b");
        second.tags = vec!["project/other".into()];
        let notes = vec![first, second];

        assert_eq!(rank_notes(&notes, "#project"), vec![0, 1]);
        assert_eq!(rank_notes(&notes, "#project/talc"), vec![0]);
        assert!(rank_notes(&notes, "#missing").is_empty());
    }

    #[test]
    fn rank_notes_passes_everything_through_for_an_empty_query() {
        let notes = vec![note("/v/a.md", "a"), note("/v/b.md", "b")];
        assert_eq!(rank_notes(&notes, ""), vec![0, 1]);
    }

    #[test]
    fn initial_notes_prefers_recent_then_fills_with_file_order() {
        let notes: Vec<NoteBrief> = (0..20)
            .map(|index| note(&format!("/v/n{index}.md"), &format!("n{index}")))
            .collect();
        let order = vec!["/v/n7.md".to_string(), "/v/n3.md".to_string()];
        let picked = initial_notes(&notes, &order);

        assert!(picked.len() >= INITIAL_FILL);
        assert_eq!(picked[0], 7, "最近打开的排最前");
        assert_eq!(picked[1], 3);
        assert_eq!(picked[2], 0, "补齐按文件名顺序，跳过已在最近列表里的");
        assert!(!picked[2..].contains(&7), "补进来的部分不重复最近列表");
    }

    #[test]
    fn initial_notes_stops_at_twelve_recent_entries() {
        let notes: Vec<NoteBrief> = (0..20)
            .map(|index| note(&format!("/v/n{index}.md"), &format!("n{index}")))
            .collect();
        let order: Vec<String> = (0..15).map(|index| format!("/v/n{index}.md")).collect();
        let picked = initial_notes(&notes, &order);
        assert_eq!(picked.len(), 15, "最近列表够 12 条就不再补齐");
    }

    #[test]
    fn rank_commands_orders_by_usage_when_query_is_empty() {
        let commands = vec![
            CommandEntry {
                id: "a".into(),
                label: "新建笔记".into(),
                detail: "note".into(),
            },
            CommandEntry {
                id: "b".into(),
                label: "打开设置".into(),
                detail: "settings".into(),
            },
        ];
        let mut usage = BTreeMap::new();
        bump_usage(&mut usage, "b");

        assert_eq!(rank_commands(&commands, "", &usage), vec!["b", "a"]);
    }

    #[test]
    fn rank_commands_never_surfaces_unmatched_entries() {
        let commands = vec![CommandEntry {
            id: "a".into(),
            label: "新建笔记".into(),
            detail: "note".into(),
        }];
        let usage = BTreeMap::new();
        assert!(rank_commands(&commands, "zzzz", &usage).is_empty());
        assert_eq!(rank_commands(&commands, "笔记", &usage), vec!["a"]);
    }

    #[test]
    fn usage_is_capped() {
        let mut usage = BTreeMap::new();
        for _ in 0..USAGE_CAP + 10 {
            bump_usage(&mut usage, "a");
        }
        assert_eq!(usage["a"], USAGE_CAP);
    }

    #[test]
    fn brief_deserialises_from_the_index_payload() {
        let brief: NoteBrief = serde_json::from_value(json!({
            "path": "/v/a.md",
            "title": "A",
            "aliases": ["a1"],
            "tags": ["x"]
        }))
        .unwrap();
        assert_eq!(brief.aliases, vec!["a1"]);
    }
}

//! 解析规则的行为测试：链接、标签、标题与任务列表的边界。

#![allow(clippy::unwrap_used)]

use super::*;
use crate::model::LinkKind;

fn parsed(text: &str) -> NoteMeta {
    parse("dir/note.md", text, 1, text.len() as u64)
}

#[test]
fn takes_title_from_first_h1_or_file_name() {
    assert_eq!(parsed("# 标题\n\n正文\n").title, "标题");
    assert_eq!(parsed("没有标题\n").title, "note");
    assert_eq!(
        parsed("---\ntitle: 属性标题\n---\n# H1\n").title,
        "属性标题"
    );
}

#[test]
fn reads_aliases_and_tags() {
    let note = parsed("---\naliases: [别名, other]\ntags:\n  - 项目/设计\n---\n\n#tag 正文\n");
    assert_eq!(note.aliases, vec!["别名", "other"]);
    assert_eq!(note.tags, vec!["tag", "项目/设计"]);
}

#[test]
fn tags_follow_cjk_punctuation() {
    let note = parsed("标签：#想法 与 #项目/设计 与 （#括号里）\n");
    assert_eq!(note.tags, vec!["想法", "项目/设计", "括号里"]);
}

#[test]
fn ignores_heading_anchor_inside_wikilink() {
    let note = parsed("见 [[#一个小节]] 与 [[笔记#小节|别名]]\n");
    assert!(note.tags.is_empty());
}

#[test]
fn ignores_hashes_that_are_not_tags() {
    let note = parsed("# 标题\n\n## 小节\n\n见 [锚点](#小节) 与 `#代码` 与 #123。\n");
    assert!(note.tags.is_empty());
}

#[test]
fn collects_wiki_and_markdown_links_with_spans() {
    let text = "# 标题\n\n见 [[目标]] 与 [[目标#小节|别名]] 与 [文字](其他.md)。\n";
    let note = parsed(text);
    assert_eq!(note.links.len(), 3);
    let first = &note.links[0];
    assert_eq!(first.target, "目标");
    assert_eq!(&text[first.start..first.end], "目标");
    assert_eq!(note.links[1].sub.as_deref(), Some("小节"));
    assert_eq!(note.links[1].alias.as_deref(), Some("别名"));
    assert_eq!(note.links[2].kind, LinkKind::Markdown);
    assert_eq!(note.links[2].target, "其他");
}

#[test]
fn skips_links_inside_code() {
    let note = parsed("```\n[[围栏]]\n```\n\n行内 `[[代码]]` 不算\n");
    assert!(note.links.is_empty());
}

#[test]
fn counts_embeds() {
    let note = parsed("![[图片.png]]\n\n![[另一篇]]\n");
    assert_eq!(note.links.len(), 2);
    assert!(note.links.iter().all(|link| link.embed));
}

#[test]
fn reads_tasks() {
    let note = parsed("- [ ] 待办\n- [x] 已完成\n- 普通条目\n");
    assert_eq!(note.tasks.len(), 2);
    assert!(!note.tasks[0].done);
    assert!(note.tasks[1].done);
    assert_eq!(note.tasks[0].text, "待办");
}

#[test]
fn keeps_line_numbers_across_front_matter() {
    let note = parsed("---\ntags: [a]\n---\n\n# 标题\n\n## 小节\n");
    assert_eq!(note.headings[0].line, 5);
    assert_eq!(note.headings[1].line, 7);
}

#[test]
fn recognises_markdown_extensions() {
    assert!(is_markdown("a/b.md"));
    assert!(is_markdown("a/b.MDX"));
    assert!(!is_markdown("a/b.png"));
    assert_eq!(stem("a/b.md"), "b");
    assert_eq!(stem("b.markdown"), "b");
}

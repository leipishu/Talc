//! 解析的行为测试。语料以 `docs/` 里的真实写法为准，不另造一套语法。

#![allow(clippy::panic)]

use super::*;

fn blocks_of(text: &str) -> Vec<Block> {
    parse(text, &[]).doc.blocks
}

#[test]
fn heading_and_paragraph() {
    let blocks = blocks_of("## 标题\n\n正文 **粗**\n");
    assert!(matches!(blocks[0], Block::Heading { level: 2, .. }));
    assert!(matches!(blocks[1], Block::Para(_)));
}

#[test]
fn callouts_carry_kind() {
    let blocks = blocks_of("> [!TIP]\n> 先备份\n");
    match &blocks[0] {
        Block::Callout { kind, blocks } => {
            assert_eq!(*kind, CalloutKind::Tip);
            assert_eq!(blocks.len(), 1);
        }
        other => panic!("{other:?}"),
    }
}

#[test]
fn table_keeps_alignment() {
    let blocks = blocks_of("| a | b |\n| :-: | --: |\n| 1 | 2 |\n");
    match &blocks[0] {
        Block::Table(table) => {
            assert_eq!(table.align, vec![Align::Center, Align::Right]);
            assert_eq!(table.rows.len(), 1);
        }
        other => panic!("{other:?}"),
    }
}

#[test]
fn math_fence_and_inline() {
    let blocks = blocks_of("$$\na^2\n$$\n\n行内 $x$\n");
    assert!(matches!(blocks[0], Block::Math { display: true, .. }));
}

#[test]
fn mermaid_without_asset_is_flagged() {
    let parsed = parse("```mermaid\ngraph TD;\n```\n", &[]);
    assert!(matches!(parsed.doc.blocks[0], Block::Diagram { .. }));
    assert_eq!(parsed.warnings[0].code, "diagram_missing");
}

#[test]
fn task_list_marks_glyph() {
    let blocks = blocks_of("- [x] 做完\n- [ ] 未做\n");
    match &blocks[0] {
        Block::List { items, .. } => assert_eq!(items.len(), 2),
        other => panic!("{other:?}"),
    }
}

/// 回归：条目里的嵌套列表曾经把后续块整块吞掉（行内循环越界消费）。
#[test]
fn nested_list_keeps_following_blocks() {
    let blocks = blocks_of("- 甲\n  - 甲一\n\n1. 乙\n\n段落\n");
    assert_eq!(blocks.len(), 3);
    assert!(matches!(blocks[0], Block::List { ordered: false, .. }));
    assert!(matches!(blocks[1], Block::List { ordered: true, .. }));
    assert!(matches!(blocks[2], Block::Para(_)));
}

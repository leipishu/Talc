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
fn mermaid_without_asset_keeps_source_for_backend_fallback() {
    let parsed = parse("```mermaid\ngraph TD;\n```\n", &[]);
    match &parsed.doc.blocks[0] {
        Block::Diagram {
            svg, png, source, ..
        } => {
            assert!(svg.is_none());
            assert!(png.is_none());
            assert!(source.contains("graph TD"));
        }
        other => panic!("{other:?}"),
    }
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

/// 回归：第一个 HTML 块之后的整篇正文曾经全部消失（`End(HtmlBlock)` 被当成
/// 外层容器的结束）。
#[test]
fn html_block_does_not_swallow_the_rest() {
    let blocks = blocks_of("<!-- 注释 -->\n\n## 标题\n\n正文\n");
    assert_eq!(blocks.len(), 2, "{blocks:?}");
    assert!(matches!(blocks[0], Block::Heading { .. }));
    assert!(matches!(blocks[1], Block::Para(_)));
}

/// 回归：条目以 `**粗体**` 开头时，列表后面的正文曾经全部消失。
#[test]
fn list_item_starting_with_strong_keeps_following_blocks() {
    let blocks = blocks_of("- **粗体**\n- `代码`\n\n段落\n");
    assert_eq!(blocks.len(), 2, "{blocks:?}");
    assert!(matches!(blocks[0], Block::List { .. }));
    assert!(matches!(blocks[1], Block::Para(_)));
}

/// 回归：两个连续的 `$$` 块里，第二个曾经被 pulldown 解析成标题。
#[test]
fn consecutive_display_math_both_parse() {
    let text = "$$\na\n$$\n\n$$\n\\begin{bmatrix}\n1 & 0 \\\\\n0 & 1\n\\end{bmatrix}\n$$\n";
    let blocks = blocks_of(text);
    let math: Vec<_> = blocks
        .iter()
        .filter(|block| matches!(block, Block::Math { display: true, .. }))
        .collect();
    assert_eq!(math.len(), 2, "{blocks:?}");
}

#[test]
fn inline_html_becomes_formatting() {
    let blocks =
        blocks_of("<b>粗</b>、<i>斜</i>、<kbd>Ctrl</kbd>、H<sub>2</sub>O、x<sup>2</sup>\n");
    let Block::Para(inlines) = &blocks[0] else {
        panic!("{blocks:?}");
    };
    assert!(inlines.iter().any(|item| matches!(item, Inline::Strong(_))));
    assert!(inlines.iter().any(|item| matches!(item, Inline::Emph(_))));
    assert!(inlines.iter().any(|item| matches!(item, Inline::Code(_))));
    assert!(inlines.iter().any(|item| matches!(item, Inline::Sub(_))));
    assert!(inlines.iter().any(|item| matches!(item, Inline::Sup(_))));
}

#[test]
fn html_table_becomes_table_block() {
    let text = "<table><thead><tr><th>分组</th><th>项目</th></tr></thead>\
<tbody><tr><td>研发</td><td>后端</td></tr></tbody></table>\n";
    let blocks = blocks_of(text);
    assert!(matches!(blocks[0], Block::Table(_)), "{blocks:?}");
}

#[test]
fn details_block_keeps_html_and_content() {
    let blocks = blocks_of("<details>\n<summary>展开</summary>\n\n- 条目\n\n</details>\n");
    assert!(matches!(blocks[0], Block::Html(_)), "{blocks:?}");
    assert!(matches!(blocks[1], Block::List { .. }));
    // 结束标签也要留着：丢掉它，HTML 产物里的 <details> 永远合不上，
    // 后面整篇都被折叠进去
    assert!(matches!(blocks[2], Block::Html(_)), "{blocks:?}");
    assert_eq!(blocks.len(), 3, "{blocks:?}");
}

#[test]
fn containers_carry_kind_title_and_inner_blocks() {
    let blocks = blocks_of("前\n\n::: warning 注意安全\n正文 **加粗**\n\n- 条目\n:::\n\n后\n");
    assert!(matches!(&blocks[0], Block::Para(_)));
    match &blocks[1] {
        Block::Container {
            kind,
            title,
            blocks,
        } => {
            assert_eq!(*kind, crate::ir::ContainerKind::Warning);
            assert_eq!(title.as_deref(), Some("注意安全"));
            assert_eq!(blocks.len(), 2);
            assert!(matches!(blocks[0], Block::Para(_)));
            assert!(matches!(blocks[1], Block::List { .. }));
        }
        other => panic!("{other:?}"),
    }
    assert!(matches!(&blocks[2], Block::Para(_)));
}

#[test]
fn container_aliases_and_default_title() {
    let blocks = blocks_of("::: info\n内容\n:::\n");
    match &blocks[0] {
        Block::Container { kind, title, .. } => {
            assert_eq!(*kind, crate::ir::ContainerKind::Info);
            assert_eq!(title, &None);
        }
        other => panic!("{other:?}"),
    }
}

#[test]
fn container_marker_inside_fence_is_not_a_container() {
    let blocks = blocks_of("```md\n::: tip\n示例\n:::\n```\n");
    assert!(matches!(blocks[0], Block::Code { .. }), "{blocks:?}");
    assert_eq!(blocks.len(), 1);
}

#[test]
fn unclosed_container_stays_plain_text() {
    let blocks = blocks_of("::: tip\n未闭合\n");
    assert!(matches!(blocks[0], Block::Para(_)), "{blocks:?}");
    assert!(!blocks.iter().any(|b| matches!(b, Block::Container { .. })));
}

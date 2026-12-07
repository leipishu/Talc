//! 索引的行为测试。夹具共用一份三篇笔记的沙箱目录。

#![allow(clippy::unwrap_used)]

use std::path::PathBuf;

use crate::model::GraphQuery;

use super::Index;

fn sandbox(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("talc-index-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("项目")).unwrap();
    std::fs::write(
        dir.join("索引.md"),
        "# 索引\n\n- [[笔记]]\n- [[项目/设计]]\n",
    )
    .unwrap();
    std::fs::write(
        dir.join("笔记.md"),
        "---\naliases: [别名]\n---\n\n# 笔记\n\n#项目\n",
    )
    .unwrap();
    std::fs::write(
        dir.join("项目/设计.md"),
        "# 设计\n\n见 [[笔记]] 与 [[不存在]]。\n",
    )
    .unwrap();
    dir
}

#[test]
fn briefs_of_returns_only_requested_paths() {
    let dir = sandbox("briefs");
    let index = Index::build(&dir).unwrap();
    assert_eq!(index.briefs().len(), 3);

    let some = index.briefs_of(&["笔记.md".to_string(), "缺失.md".to_string()]);
    assert_eq!(some.len(), 1);
    assert_eq!(some[0].path, "笔记.md");
}

#[test]
fn builds_backlinks_and_tags() {
    let dir = sandbox("build");
    let index = Index::build(&dir).unwrap();
    assert_eq!(index.note_count(), 3);

    let links = index.links_of("笔记.md");
    assert_eq!(links.backlinks.len(), 2);
    assert!(links
        .backlinks
        .iter()
        .all(|item| item.text.contains("[[笔记]]")));

    let tags = index.tags();
    assert_eq!(tags[0].name, "项目");
    assert_eq!(tags[0].count, 1);

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn reports_unresolved_outgoing() {
    let dir = sandbox("unresolved");
    let index = Index::build(&dir).unwrap();
    let links = index.links_of("项目/设计.md");
    assert_eq!(links.outgoing.len(), 2);
    assert!(links.outgoing.iter().any(|item| item.resolved.is_none()));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn incremental_upsert_updates_backlinks() {
    let dir = sandbox("upsert");
    let mut index = Index::build(&dir).unwrap();
    std::fs::write(dir.join("新.md"), "# 新\n\n[[笔记]]\n").unwrap();
    index.upsert(&dir, "新.md").unwrap();
    assert_eq!(index.links_of("笔记.md").backlinks.len(), 3);

    std::fs::remove_file(dir.join("新.md")).unwrap();
    // 删除也要报出来：前端按 changed 增量补元数据，靠"没返回"推不出删哪条
    assert_eq!(index.sync(&dir).unwrap(), vec!["新.md".to_string()]);
    assert_eq!(index.links_of("笔记.md").backlinks.len(), 2);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn sync_picks_up_external_edits() {
    let dir = sandbox("sync");
    let mut index = Index::build(&dir).unwrap();
    std::fs::write(
        dir.join("索引.md"),
        "# 索引\n\n- [[笔记]]\n- [[项目/设计]]\n- [[新目标]]\n",
    )
    .unwrap();
    let changed = index.sync(&dir).unwrap();
    assert_eq!(changed, vec!["索引.md".to_string()]);
    assert!(index.links_of("索引.md").outgoing.len() == 3);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn graph_links_notes_once() {
    let dir = sandbox("graph");
    let index = Index::build(&dir).unwrap();
    let graph = index.graph(&GraphQuery::default());
    assert_eq!(graph.nodes.len(), 3);
    assert_eq!(graph.edges.len(), 3);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn graph_local_depth_expands_one_hop_at_a_time() {
    let dir = sandbox("graph-local");
    std::fs::write(dir.join("链.md"), "# 链\n\n[[笔记]]\n").unwrap();
    let index = Index::build(&dir).unwrap();

    let near = index.graph(&GraphQuery {
        focus: Some("索引.md".to_string()),
        depth: 1,
        ..GraphQuery::default()
    });
    // 索引 -> 笔记、项目/设计；链 只连到笔记，一跳之外
    assert_eq!(near.nodes.len(), 3);
    assert!(!near.nodes.iter().any(|node| node.id == "链.md"));

    let far = index.graph(&GraphQuery {
        focus: Some("索引.md".to_string()),
        depth: 2,
        ..GraphQuery::default()
    });
    assert_eq!(far.nodes.len(), 4);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn graph_can_draw_unresolved_targets() {
    let dir = sandbox("graph-unresolved");
    let index = Index::build(&dir).unwrap();

    let plain = index.graph(&GraphQuery::default());
    assert!(!plain.nodes.iter().any(|node| !node.resolved));

    let with_holes = index.graph(&GraphQuery {
        unresolved: true,
        ..GraphQuery::default()
    });
    let hole = with_holes.nodes.iter().find(|node| !node.resolved).unwrap();
    assert_eq!(hole.label, "不存在");
    assert_eq!(hole.id, "?不存在");
    assert_eq!(hole.degree, 1);
    // 多出来的是那一个未解析目标
    assert_eq!(with_holes.nodes.len(), plain.nodes.len() + 1);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn graph_filters_by_tag_search_and_orphans() {
    let dir = sandbox("graph-filter");
    std::fs::write(dir.join("孤.md"), "# 孤岛\n").unwrap();
    let index = Index::build(&dir).unwrap();

    let tagged = index.graph(&GraphQuery {
        tag: Some("项目".to_string()),
        ..GraphQuery::default()
    });
    assert_eq!(tagged.nodes.len(), 1);
    assert_eq!(tagged.nodes[0].id, "笔记.md");
    assert!(tagged.edges.is_empty());

    let found = index.graph(&GraphQuery {
        search: Some("设计".to_string()),
        ..GraphQuery::default()
    });
    assert_eq!(found.nodes.len(), 1);
    assert_eq!(found.nodes[0].id, "项目/设计.md");

    let with_orphan = index.graph(&GraphQuery::default());
    assert!(with_orphan.nodes.iter().any(|node| node.id == "孤.md"));

    let without_orphan = index.graph(&GraphQuery {
        orphans: false,
        ..GraphQuery::default()
    });
    assert!(!without_orphan.nodes.iter().any(|node| node.id == "孤.md"));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn search_matches_text_and_filters() {
    let dir = sandbox("search");
    let index = Index::build(&dir).unwrap();

    let result = index.search("设计", 50);
    assert!(result.hits.iter().any(|hit| hit.path == "项目/设计.md"));
    assert!(result.total >= 1);

    let tagged = index.search("tag:#项目", 50);
    assert_eq!(tagged.files, 1);
    assert_eq!(tagged.hits[0].path, "笔记.md");

    let excluded = index.search("tag:#项目 -笔记", 50);
    assert_eq!(excluded.files, 0);
    let negated = index.search("-设计", 50);
    assert!(negated.hits.iter().all(|hit| !hit.path.contains("设计")));

    assert!(index.search("   ", 50).hits.is_empty());
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn rename_rewrites_references() {
    let dir = sandbox("rename");
    let mut index = Index::build(&dir).unwrap();

    let report = index.rename("笔记.md", "改名.md", true, &[]).unwrap();
    assert_eq!(report.rewritten, 2);
    assert_eq!(report.files.len(), 2);

    let text = std::fs::read_to_string(dir.join("索引.md")).unwrap();
    assert!(text.contains("[[改名]]"));
    assert!(!text.contains("[[笔记]]"));
    assert_eq!(index.links_of("改名.md").backlinks.len(), 2);
    let _ = std::fs::remove_dir_all(&dir);
}

/// 性能冒烟：本地跑 `cargo test -p talc-index -- --ignored --nocapture`。
/// 不进 CI——生成一万个文件在流水线上太慢，而这条断言只用来发现"数量级"退化。
#[test]
#[ignore = "manual perf smoke"]
fn indexes_ten_thousand_notes() {
    let dir = std::env::temp_dir().join(format!("talc-index-big-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();

    for index in 0..10_000 {
        let body = format!(
            "# 笔记 {index}\n\n#项目/子{}\n\n见 [[笔记 {}]] 与 [[不存在 {}]]。\n\n- [ ] 待办 {index}\n\n{}",
            index % 20,
            (index + 1) % 10_000,
            index % 500,
            "正文占位。".repeat(20)
        );
        std::fs::write(dir.join(format!("n{index}.md")), body).unwrap();
    }

    let started = std::time::Instant::now();
    let mut index = Index::build(&dir).unwrap();
    let build = started.elapsed();
    assert_eq!(index.note_count(), 10_000);

    let started = std::time::Instant::now();
    let result = index.search("tag:#项目 正文", 500);
    let search = started.elapsed();

    let started = std::time::Instant::now();
    index.upsert(&dir, "n0.md").unwrap();
    let incremental = started.elapsed();

    println!(
        "build {build:?} · search {search:?} · upsert {incremental:?} · hits {}",
        result.total
    );
    // release 下按 §5.9 的预算卡；debug 慢一个数量级，放宽但保留数量级防线
    let (build_cap, search_cap, upsert_cap) = if cfg!(debug_assertions) {
        (8_000, 400, 200)
    } else {
        (3_000, 80, 30)
    };

    assert!(result.total > 0);
    assert!(build.as_millis() < build_cap, "build {build:?}");
    assert!(search.as_millis() < search_cap, "search {search:?}");
    assert!(
        incremental.as_millis() < upsert_cap,
        "upsert {incremental:?}"
    );

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn rename_skips_dirty_buffers() {
    let dir = sandbox("rename-skip");
    let mut index = Index::build(&dir).unwrap();
    let skip = vec!["索引.md".to_string()];
    let report = index.rename("笔记.md", "改名.md", true, &skip).unwrap();
    assert_eq!(report.skipped, skip);
    assert_eq!(report.files, vec!["项目/设计.md".to_string()]);
    let _ = std::fs::remove_dir_all(&dir);
}

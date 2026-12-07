//! 图谱与标签：节点、边、局部跳数、标签树。
//!
//! 过滤与跳数都在这里算完，前端只负责布局与绘制（ADR-0013）。

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use crate::model::{GraphData, GraphEdge, GraphNode, GraphQuery, TagNode};

use super::Index;

impl Index {
    pub fn tags(&self) -> Vec<TagNode> {
        // 前缀 -> 含该前缀（含子标签）的笔记集合
        let mut prefix: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
        for (tag, paths) in &self.tags {
            let mut acc = String::new();
            for segment in tag.split('/').filter(|item| !item.is_empty()) {
                if !acc.is_empty() {
                    acc.push('/');
                }
                acc.push_str(segment);
                prefix
                    .entry(acc.clone())
                    .or_default()
                    .extend(paths.iter().cloned());
            }
        }
        build_tags(&prefix, "", 1)
    }

    /// 图谱。节点是笔记（可选未解析目标），边是已解析的链接；自链接不画。
    ///
    /// 过滤顺序是"先建全图、再裁剪"：局部图谱要在完整的邻接关系上做 BFS，
    /// 先按标签裁掉节点再算跳数，跳数会因为中间节点被删而凭空变长。
    pub fn graph(&self, query: &GraphQuery) -> GraphData {
        let mut edges: Vec<GraphEdge> = Vec::new();
        let mut seen: HashSet<(String, String)> = HashSet::new();
        let mut degree: HashMap<String, usize> = HashMap::new();

        for (path, entry) in &self.notes {
            for link in &entry.meta.links {
                let target = match &link.resolved {
                    Some(target) => target.clone(),
                    None if query.unresolved => unresolved_id(&link.target),
                    None => continue,
                };
                if target == *path || !seen.insert((path.clone(), target.clone())) {
                    continue;
                }
                *degree.entry(path.clone()).or_default() += 1;
                *degree.entry(target.clone()).or_default() += 1;
                edges.push(GraphEdge {
                    source: path.clone(),
                    target,
                });
            }
        }

        let mut nodes: BTreeMap<String, GraphNode> = BTreeMap::new();
        for (path, entry) in &self.notes {
            nodes.insert(
                path.clone(),
                GraphNode {
                    id: path.clone(),
                    label: entry.meta.title.clone(),
                    tags: entry.meta.tags.clone(),
                    degree: 0,
                    resolved: true,
                },
            );
        }
        if query.unresolved {
            for edge in &edges {
                for id in [&edge.source, &edge.target] {
                    let Some(name) = id.strip_prefix(UNRESOLVED_PREFIX) else {
                        continue;
                    };
                    nodes.entry(id.clone()).or_insert(GraphNode {
                        id: id.clone(),
                        label: name.to_string(),
                        tags: Vec::new(),
                        degree: 0,
                        resolved: false,
                    });
                }
            }
        }
        for (id, node) in nodes.iter_mut() {
            node.degree = degree.get(id).copied().unwrap_or(0);
        }

        let reachable = query
            .focus
            .as_deref()
            .filter(|_| query.depth > 0)
            .map(|focus| reachable_within(&edges, focus, query.depth.min(3)));

        let needle = query
            .search
            .as_deref()
            .map(|text| text.trim().to_lowercase())
            .filter(|text| !text.is_empty());

        nodes.retain(|id, node| {
            if let Some(keep) = &reachable {
                if !keep.contains(id) {
                    return false;
                }
            }
            if !matches_tag(&node.tags, query.tag.as_deref()) {
                return false;
            }
            // 局部图谱的中心节点可能度数为 0，它必须留下，否则视图是空的
            if reachable.is_none() && node.degree == 0 && !query.orphans {
                return false;
            }
            match &needle {
                Some(needle) => format!("{}\n{}", node.label, node.id)
                    .to_lowercase()
                    .contains(needle),
                None => true,
            }
        });

        let kept: HashSet<&str> = nodes.keys().map(String::as_str).collect();
        edges.retain(|edge| {
            kept.contains(edge.source.as_str()) && kept.contains(edge.target.as_str())
        });

        GraphData {
            nodes: nodes.into_values().collect(),
            edges,
        }
    }
}

fn build_tags(
    prefix: &BTreeMap<String, BTreeSet<String>>,
    base: &str,
    depth: usize,
) -> Vec<TagNode> {
    if depth > 16 {
        return Vec::new();
    }
    let mut out = Vec::new();
    for (tag, paths) in prefix {
        let rest = if base.is_empty() {
            tag.as_str()
        } else {
            match tag
                .strip_prefix(base)
                .and_then(|item| item.strip_prefix('/'))
            {
                Some(rest) => rest,
                None => continue,
            }
        };
        // 只处理本层的直接子节点，孙节点交给递归
        if rest.contains('/') {
            continue;
        }
        out.push(TagNode {
            name: rest.to_string(),
            count: paths.len(),
            children: build_tags(prefix, tag, depth + 1),
        });
    }
    out
}

/// 未解析节点的 id 前缀。`?` 不会出现在合法路径里（Windows 禁用、POSIX 也少见），
/// 用它把"磁盘上还没有的笔记"和真实路径分开，前端据此画虚线。
const UNRESOLVED_PREFIX: &str = "?";

fn unresolved_id(target: &str) -> String {
    format!("{UNRESOLVED_PREFIX}{target}")
}

fn matches_tag(tags: &[String], wanted: Option<&str>) -> bool {
    match wanted {
        None => true,
        Some(wanted) => tags
            .iter()
            .any(|item| item == wanted || item.starts_with(&format!("{wanted}/"))),
    }
}

/// 从 `focus` 出发、最多 `depth` 跳能到达的节点（无向 BFS）。
/// 图谱里的"距离"是链接关系，方向不重要——A 链到 B，看 A 时 B 就在一跳内。
fn reachable_within(edges: &[GraphEdge], focus: &str, depth: usize) -> HashSet<String> {
    let mut adjacency: HashMap<&str, Vec<&str>> = HashMap::new();
    for edge in edges {
        adjacency
            .entry(edge.source.as_str())
            .or_default()
            .push(edge.target.as_str());
        adjacency
            .entry(edge.target.as_str())
            .or_default()
            .push(edge.source.as_str());
    }

    let mut visited: HashSet<String> = HashSet::new();
    visited.insert(focus.to_string());
    let mut frontier = vec![focus.to_string()];

    for _ in 0..depth {
        let mut next: Vec<String> = Vec::new();
        for id in &frontier {
            for neighbor in adjacency.get(id.as_str()).into_iter().flatten() {
                if visited.insert((*neighbor).to_string()) {
                    next.push((*neighbor).to_string());
                }
            }
        }
        if next.is_empty() {
            break;
        }
        frontier = next;
    }
    visited
}

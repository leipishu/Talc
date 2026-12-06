//! 笔记模式的窗格布局树。
//!
//! 只有两种节点：叶子（一组标签）与分屏（横或竖 + 比例 + 两个子节点）。
//! 所有操作都是纯函数并返回新树，方便单测；渲染层只负责把树画出来。
//!
//! 不变量：
//! 1. 至少一个叶子；允许空叶子（新建分屏时还没有文件），关闭时才移除。
//! 2. 不存在只有一个子节点的分屏：`normalize` 负责提升。
//! 3. `ratio` 夹在 0.15–0.85，避免某一栏被拖到不可见。
//! 4. 叶子数 ≤ 4：超过之后分屏收益小于认知成本。
//!
//! 对应 `src/notes/layout/layoutTree.ts`。

use serde::{Deserialize, Serialize};

pub const MAX_LEAVES: usize = 4;
pub const MIN_RATIO: f64 = 0.15;
pub const MAX_RATIO: f64 = 0.85;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SplitDir {
    Row,
    Col,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LeafNode {
    pub id: String,
    pub tabs: Vec<String>,
    pub active: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum LayoutNode {
    Leaf(LeafNode),
    Split(SplitNode),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SplitNode {
    pub id: String,
    pub dir: SplitDir,
    pub ratio: f64,
    pub first: Box<LayoutNode>,
    pub second: Box<LayoutNode>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SplitSide {
    Left,
    Right,
    Top,
    Bottom,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Direction {
    Left,
    Right,
    Up,
    Down,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Rect {
    pub const UNIT: Rect = Rect {
        x: 0.0,
        y: 0.0,
        w: 1.0,
        h: 1.0,
    };

    pub fn center(self) -> (f64, f64) {
        (self.x + self.w / 2.0, self.y + self.h / 2.0)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct SplitLine {
    pub id: String,
    pub dir: SplitDir,
    pub rect: Rect,
    pub ratio: f64,
}

pub fn create_leaf(id: impl Into<String>, tabs: Vec<String>, active: Option<String>) -> LeafNode {
    LeafNode {
        id: id.into(),
        tabs,
        active,
    }
}

impl LayoutNode {
    pub fn leaf(id: impl Into<String>) -> LayoutNode {
        LayoutNode::Leaf(create_leaf(id, Vec::new(), None))
    }

    pub fn is_leaf(&self) -> bool {
        matches!(self, LayoutNode::Leaf(_))
    }

    pub fn find_leaf(&self, id: &str) -> Option<&LeafNode> {
        match self {
            LayoutNode::Leaf(leaf) => (leaf.id == id).then_some(leaf),
            LayoutNode::Split(split) => split
                .first
                .find_leaf(id)
                .or_else(|| split.second.find_leaf(id)),
        }
    }

    pub fn leaves(&self) -> Vec<&LeafNode> {
        let mut out = Vec::new();
        self.collect_into(&mut out);
        out
    }

    fn collect_into<'a>(&'a self, out: &mut Vec<&'a LeafNode>) {
        match self {
            LayoutNode::Leaf(leaf) => out.push(leaf),
            LayoutNode::Split(split) => {
                split.first.collect_into(out);
                split.second.collect_into(out);
            }
        }
    }

    pub fn map_leaves(&self, run: &dyn Fn(&LeafNode) -> LeafNode) -> LayoutNode {
        match self {
            LayoutNode::Leaf(leaf) => LayoutNode::Leaf(run(leaf)),
            LayoutNode::Split(split) => LayoutNode::Split(SplitNode {
                first: Box::new(split.first.map_leaves(run)),
                second: Box::new(split.second.map_leaves(run)),
                ..split.clone()
            }),
        }
    }

    pub fn update_leaf(&self, id: &str, run: &dyn Fn(&LeafNode) -> LeafNode) -> LayoutNode {
        self.map_leaves(&|leaf| {
            if leaf.id == id {
                run(leaf)
            } else {
                leaf.clone()
            }
        })
    }

    fn replace_leaf(&self, id: &str, next: LayoutNode) -> LayoutNode {
        match self {
            LayoutNode::Leaf(leaf) => {
                if leaf.id == id {
                    next
                } else {
                    self.clone()
                }
            }
            LayoutNode::Split(split) => LayoutNode::Split(SplitNode {
                first: Box::new(split.first.replace_leaf(id, next.clone())),
                second: Box::new(split.second.replace_leaf(id, next)),
                ..split.clone()
            }),
        }
    }

    /// 把某个叶子一分为二。达到上限或目标不存在时原样返回。
    pub fn split_leaf(&self, target_id: &str, side: SplitSide, new_leaf_id: &str) -> LayoutNode {
        if self.find_leaf(target_id).is_none() || self.leaves().len() >= MAX_LEAVES {
            return self.clone();
        }
        let target = match self.find_leaf(target_id) {
            Some(leaf) => leaf.clone(),
            None => return self.clone(),
        };
        let fresh = LayoutNode::leaf(new_leaf_id);
        let before = matches!(side, SplitSide::Left | SplitSide::Top);
        let (first, second) = if before {
            (fresh, LayoutNode::Leaf(target))
        } else {
            (LayoutNode::Leaf(target), fresh)
        };
        let dir = match side {
            SplitSide::Left | SplitSide::Right => SplitDir::Row,
            SplitSide::Top | SplitSide::Bottom => SplitDir::Col,
        };
        self.replace_leaf(
            target_id,
            LayoutNode::Split(SplitNode {
                id: format!("split-{new_leaf_id}"),
                dir,
                ratio: 0.5,
                first: Box::new(first),
                second: Box::new(second),
            }),
        )
    }

    /// 移除一个叶子；整棵树只剩它时返回 None，由调用方补一个空叶子。
    pub fn remove_leaf(&self, id: &str) -> Option<LayoutNode> {
        match self {
            LayoutNode::Leaf(leaf) => {
                if leaf.id == id {
                    None
                } else {
                    Some(self.clone())
                }
            }
            LayoutNode::Split(split) => {
                let first = split.first.remove_leaf(id);
                let second = split.second.remove_leaf(id);
                match (first, second) {
                    (None, None) => None,
                    (Some(only), None) | (None, Some(only)) => Some(only),
                    (Some(first), Some(second)) => Some(LayoutNode::Split(SplitNode {
                        first: Box::new(first),
                        second: Box::new(second),
                        ..split.clone()
                    })),
                }
            }
        }
    }

    /// 把只剩一个子节点的分屏提升掉，并夹住比例。
    pub fn normalize(self) -> Option<LayoutNode> {
        match self {
            LayoutNode::Leaf(_) => Some(self),
            LayoutNode::Split(split) => {
                let first = split.first.normalize();
                let second = split.second.normalize();
                match (first, second) {
                    (None, None) => None,
                    (Some(only), None) | (None, Some(only)) => Some(only),
                    (Some(first), Some(second)) => Some(LayoutNode::Split(SplitNode {
                        id: split.id,
                        dir: split.dir,
                        ratio: clamp_ratio(split.ratio),
                        first: Box::new(first),
                        second: Box::new(second),
                    })),
                }
            }
        }
    }

    pub fn set_ratio(&self, split_id: &str, ratio: f64) -> LayoutNode {
        match self {
            LayoutNode::Leaf(_) => self.clone(),
            LayoutNode::Split(split) => {
                if split.id == split_id {
                    return LayoutNode::Split(SplitNode {
                        ratio: clamp_ratio(ratio),
                        ..split.clone()
                    });
                }
                LayoutNode::Split(SplitNode {
                    first: Box::new(split.first.set_ratio(split_id, ratio)),
                    second: Box::new(split.second.set_ratio(split_id, ratio)),
                    ..split.clone()
                })
            }
        }
    }

    /// 每个叶子在单位矩形里的位置（按树的遍历顺序）。
    pub fn bounds(&self) -> Vec<(String, Rect)> {
        let mut out = Vec::new();
        self.collect_bounds(Rect::UNIT, &mut out);
        out
    }

    fn collect_bounds(&self, rect: Rect, out: &mut Vec<(String, Rect)>) {
        match self {
            LayoutNode::Leaf(leaf) => out.push((leaf.id.clone(), rect)),
            LayoutNode::Split(split) => {
                let (first, second) = children_rects(split, rect);
                split.first.collect_bounds(first, out);
                split.second.collect_bounds(second, out);
            }
        }
    }

    /// 所有分隔条。叶子平铺渲染，分隔条只能从树上单独取。
    pub fn split_lines(&self) -> Vec<SplitLine> {
        let mut out = Vec::new();
        self.collect_split_lines(Rect::UNIT, &mut out);
        out
    }

    fn collect_split_lines(&self, rect: Rect, out: &mut Vec<SplitLine>) {
        let LayoutNode::Split(split) = self else {
            return;
        };
        out.push(SplitLine {
            id: split.id.clone(),
            dir: split.dir,
            rect,
            ratio: split.ratio,
        });
        let (first, second) = children_rects(split, rect);
        split.first.collect_split_lines(first, out);
        split.second.collect_split_lines(second, out);
    }

    /// 方向键 / 关闭窗格之后该把焦点交给谁：先看方向是否一致，再看偏移是否最小。
    pub fn neighbor_of(&self, id: &str, dir: Direction) -> Option<String> {
        let bounds = self.bounds();
        let self_rect = bounds.iter().find(|(leaf, _)| leaf == id)?.1;
        let (cx, cy) = self_rect.center();

        let mut best: Option<(String, f64)> = None;
        for (other_id, rect) in &bounds {
            if other_id == id {
                continue;
            }
            let (ox, oy) = rect.center();
            let dx = ox - cx;
            let dy = oy - cy;
            let ahead = match dir {
                Direction::Left => -dx,
                Direction::Right => dx,
                Direction::Up => -dy,
                Direction::Down => dy,
            };
            if ahead <= 0.0 {
                continue;
            }
            let across = match dir {
                Direction::Left | Direction::Right => dy.abs(),
                Direction::Up | Direction::Down => dx.abs(),
            };
            let score = ahead + across * 2.0;
            let wins = match &best {
                None => true,
                Some((_, best_score)) => score < *best_score,
            };
            if wins {
                best = Some((other_id.clone(), score));
            }
        }
        best.map(|(id, _)| id)
    }
}

pub fn clamp_ratio(ratio: f64) -> f64 {
    if !ratio.is_finite() {
        return 0.5;
    }
    ratio.clamp(MIN_RATIO, MAX_RATIO)
}

/// 一个分屏的两块子矩形。渲染与命中测试共用，避免两处各算一遍算错。
pub fn children_rects(node: &SplitNode, rect: Rect) -> (Rect, Rect) {
    match node.dir {
        SplitDir::Row => {
            let w = rect.w * node.ratio;
            (
                Rect {
                    x: rect.x,
                    y: rect.y,
                    w,
                    h: rect.h,
                },
                Rect {
                    x: rect.x + w,
                    y: rect.y,
                    w: rect.w - w,
                    h: rect.h,
                },
            )
        }
        SplitDir::Col => {
            let h = rect.h * node.ratio;
            (
                Rect {
                    x: rect.x,
                    y: rect.y,
                    w: rect.w,
                    h,
                },
                Rect {
                    x: rect.x,
                    y: rect.y + h,
                    w: rect.w,
                    h: rect.h - h,
                },
            )
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]
mod tests {
    use super::*;
    use serde_json::json;

    fn leaf(id: &str) -> LayoutNode {
        LayoutNode::leaf(id)
    }

    fn split_row(first: LayoutNode, second: LayoutNode) -> LayoutNode {
        LayoutNode::Split(SplitNode {
            id: "s1".into(),
            dir: SplitDir::Row,
            ratio: 0.5,
            first: Box::new(first),
            second: Box::new(second),
        })
    }

    #[test]
    fn split_leaf_places_new_leaf_on_requested_side() {
        let tree = leaf("a").split_leaf("a", SplitSide::Right, "b");
        let leaves: Vec<_> = tree.leaves().into_iter().map(|l| l.id.clone()).collect();
        assert_eq!(leaves, vec!["a", "b"]);

        let tree = leaf("a").split_leaf("a", SplitSide::Left, "b");
        let leaves: Vec<_> = tree.leaves().into_iter().map(|l| l.id.clone()).collect();
        assert_eq!(leaves, vec!["b", "a"]);
    }

    #[test]
    fn split_leaf_refuses_past_the_leaf_budget() {
        let mut tree = leaf("a");
        for id in ["b", "c", "d"] {
            tree = tree.split_leaf("a", SplitSide::Right, id);
        }
        assert_eq!(tree.leaves().len(), MAX_LEAVES);

        let before = tree.clone();
        let after = tree.split_leaf("a", SplitSide::Right, "e");
        assert_eq!(after, before, "第 5 个叶子必须被拒绝");
    }

    #[test]
    fn split_leaf_ignores_unknown_target() {
        let tree = leaf("a");
        assert_eq!(tree.split_leaf("nope", SplitSide::Right, "b"), tree);
    }

    #[test]
    fn removing_last_leaf_returns_none_and_normalize_promotes_sibling() {
        assert_eq!(leaf("a").remove_leaf("a"), None);

        let tree = split_row(leaf("a"), leaf("b"));
        let promoted = tree.remove_leaf("a").unwrap().normalize().unwrap();
        assert!(promoted.is_leaf());
        assert_eq!(promoted.find_leaf("b").unwrap().id, "b");
    }

    #[test]
    fn normalize_clamps_ratio_and_keeps_both_sides() {
        let mut tree = split_row(leaf("a"), leaf("b"));
        if let LayoutNode::Split(split) = &mut tree {
            split.ratio = 9.9;
        }
        let tree = tree.normalize().unwrap();
        match tree {
            LayoutNode::Split(split) => assert_eq!(split.ratio, MAX_RATIO),
            LayoutNode::Leaf(_) => panic!("two leaves must stay a split"),
        }
    }

    #[test]
    fn clamp_ratio_rejects_non_finite_input() {
        assert_eq!(clamp_ratio(f64::NAN), 0.5);
        assert_eq!(clamp_ratio(0.0), MIN_RATIO);
        assert_eq!(clamp_ratio(1.0), MAX_RATIO);
        assert_eq!(clamp_ratio(0.4), 0.4);
    }

    #[test]
    fn set_ratio_only_touches_the_target_split() {
        let tree = split_row(leaf("a"), leaf("b"));
        let updated = tree.set_ratio("s1", 0.3);
        match &updated {
            LayoutNode::Split(split) => assert!((split.ratio - 0.3).abs() < f64::EPSILON),
            LayoutNode::Leaf(_) => panic!("expected split"),
        }
        match &tree.set_ratio("missing", 0.3) {
            LayoutNode::Split(split) => assert_eq!(split.ratio, 0.5),
            LayoutNode::Leaf(_) => panic!("expected split"),
        }
    }

    #[test]
    fn bounds_partition_the_unit_rect() {
        let tree = split_row(leaf("a"), leaf("b"));
        let bounds = tree.bounds();
        assert_eq!(bounds.len(), 2);
        let (_, first) = &bounds[0];
        let (_, second) = &bounds[1];
        assert_eq!(first.x, 0.0);
        assert!((first.w + second.w - 1.0).abs() < 1e-9);
        assert_eq!(second.x, first.w);
    }

    #[test]
    fn neighbor_follows_direction() {
        let tree = split_row(leaf("a"), leaf("b"));
        assert_eq!(
            tree.neighbor_of("a", Direction::Right).as_deref(),
            Some("b")
        );
        assert_eq!(tree.neighbor_of("b", Direction::Left).as_deref(), Some("a"));
        assert_eq!(tree.neighbor_of("a", Direction::Left), None);
        assert_eq!(tree.neighbor_of("missing", Direction::Right), None);
    }

    #[test]
    fn split_lines_reports_geometry_of_each_split() {
        let tree = split_row(leaf("a"), leaf("b")).split_leaf("b", SplitSide::Bottom, "c");
        let lines = tree.split_lines();
        assert_eq!(lines.len(), 2);
        assert!(lines.iter().any(|line| line.dir == SplitDir::Row));
        assert!(lines.iter().any(|line| line.dir == SplitDir::Col));
    }

    #[test]
    fn serde_matches_the_typescript_payload() {
        let raw = json!({
            "kind": "split",
            "id": "s1",
            "dir": "row",
            "ratio": 0.4,
            "first": { "kind": "leaf", "id": "a", "tabs": ["t1"], "active": "t1" },
            "second": { "kind": "leaf", "id": "b", "tabs": [], "active": null }
        });
        let tree: LayoutNode = serde_json::from_value(raw).unwrap();
        assert_eq!(tree.leaves().len(), 2);
        let back = serde_json::to_value(&tree).unwrap();
        assert_eq!(back["first"]["tabs"][0], "t1");
    }
}

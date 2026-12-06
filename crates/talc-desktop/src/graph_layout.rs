//! 图谱的取数、过滤与力导向布局。
//!
//! 与原版 `graph/force.ts` 同一套思路（斥力 + 弹簧 + 向心 + 阻尼），但节点数量在
//! GPUI 这边有上限（160），所以直接用 O(n²) 迭代，不搬四叉树。

use gpui_kit::component::input::InputState;
use gpui_kit::{AppContext, Context, Window};

use crate::workspace::{GraphNodeView, Workspace};

const LIMIT: usize = 160;
const ITERATIONS: usize = 240;

impl Workspace {
    pub fn sync_graph_inputs(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.graph_search_input.is_none() {
            let input = cx.new(|cx| InputState::new(window, cx).placeholder("搜索节点…"));
            let search = input.clone();
            let sub = cx.observe(&input, move |this, _, cx| {
                this.graph_search = search.read(cx).value().to_string();
                this.rebuild_graph(cx);
            });
            self.graph_search_input = Some(input);
            self.graph_input_sub = Some(sub);
        }
        if self.graph_tag_input.is_none() {
            let input = cx.new(|cx| InputState::new(window, cx).placeholder("标签…"));
            let tag = input.clone();
            let sub = cx.observe(&input, move |this, _, cx| {
                this.graph_tag = tag.read(cx).value().to_string();
                this.rebuild_graph(cx);
            });
            self.graph_tag_input = Some(input);
            self.graph_input_sub = Some(sub);
        }
    }

    pub fn rebuild_graph(&mut self, cx: &mut Context<Self>) {
        let Some(root) = self.vault.clone() else {
            self.graph_error = Some("先打开一个库".into());
            cx.notify();
            return;
        };
        if self.index.is_none() {
            match talc_index::Index::build(&root) {
                Ok(index) => self.index = Some(index),
                Err(error) => {
                    self.graph_error = Some(format!("{error:?}"));
                    cx.notify();
                    return;
                }
            }
        }
        let Some(index) = &self.index else {
            return;
        };

        let tag = self.graph_tag.trim().to_string();
        let search = self.graph_search.trim().to_string();
        let query = talc_index::GraphQuery {
            tag: (!tag.is_empty()).then_some(tag),
            search: (!search.is_empty()).then_some(search),
            focus: self.graph_focus.clone(),
            depth: self.graph_depth,
            orphans: self.graph_orphans,
            unresolved: self.graph_unresolved,
        };
        let data = index.graph(&query);
        self.graph_edges = data.edges.len();
        self.graph_error = None;

        let limit = data.nodes.len().min(LIMIT);
        let mut nodes: Vec<GraphNodeView> = data
            .nodes
            .iter()
            .take(limit)
            .map(|node| GraphNodeView {
                id: node.id.clone(),
                label: node.label.clone(),
                degree: node.degree,
                resolved: node.resolved,
                x: 0.5,
                y: 0.5,
            })
            .collect();

        let index_of: std::collections::HashMap<&str, usize> = nodes
            .iter()
            .enumerate()
            .map(|(index, node)| (node.id.as_str(), index))
            .collect();
        let links: Vec<(usize, usize)> = data
            .edges
            .iter()
            .filter_map(|edge| {
                let from = *index_of.get(edge.source.as_str())?;
                let to = *index_of.get(edge.target.as_str())?;
                Some((from, to))
            })
            .collect();

        layout(&mut nodes, &links);
        self.graph_nodes = nodes;
        self.graph_links = links;
        cx.notify();
    }

    pub fn toggle_graph_orphans(&mut self, cx: &mut Context<Self>) {
        self.graph_orphans = !self.graph_orphans;
        self.rebuild_graph(cx);
    }

    pub fn toggle_graph_unresolved(&mut self, cx: &mut Context<Self>) {
        self.graph_unresolved = !self.graph_unresolved;
        self.rebuild_graph(cx);
    }

    pub fn toggle_graph_local(&mut self, cx: &mut Context<Self>) {
        match self.graph_focus.clone() {
            Some(_) => {
                self.graph_focus = None;
                self.graph_depth = 0;
            }
            None => {
                let Some(root) = self.vault.clone() else {
                    return;
                };
                let Some(tab) = self.active_tab() else {
                    return;
                };
                let Ok(relative) = tab.path.strip_prefix(&root) else {
                    return;
                };
                self.graph_focus = Some(relative.to_string_lossy().replace('\\', "/"));
                self.graph_depth = 1;
            }
        }
        self.rebuild_graph(cx);
    }

    pub fn set_graph_depth(&mut self, depth: usize, cx: &mut Context<Self>) {
        self.graph_depth = depth;
        self.rebuild_graph(cx);
    }

    pub fn zoom_graph(&mut self, delta: f32, cx: &mut Context<Self>) {
        self.graph_scale = (self.graph_scale + delta).clamp(0.4, 2.5);
        cx.notify();
    }

    pub fn reset_graph_view(&mut self, cx: &mut Context<Self>) {
        self.graph_scale = 1.0;
        self.graph_search.clear();
        self.graph_tag.clear();
        self.rebuild_graph(cx);
    }
}

fn layout(nodes: &mut [GraphNodeView], links: &[(usize, usize)]) {
    let n = nodes.len();
    if n == 0 {
        return;
    }
    let width = 320.0f32;
    let height = 220.0f32;

    let mut px = vec![0.0f32; n];
    let mut py = vec![0.0f32; n];
    let mut vx = vec![0.0f32; n];
    let mut vy = vec![0.0f32; n];
    for (i, node) in nodes.iter().enumerate() {
        let angle = i as f32 / n as f32 * std::f32::consts::TAU;
        let radius = 40.0 + (i as f32 % 7.0) * 22.0;
        px[i] = angle.cos() * radius + (node.degree as f32 * 4.0);
        py[i] = angle.sin() * radius;
    }

    for _ in 0..ITERATIONS {
        let mut fx = vec![0.0f32; n];
        let mut fy = vec![0.0f32; n];
        for i in 0..n {
            for j in (i + 1)..n {
                let dx = px[j] - px[i];
                let dy = py[j] - py[i];
                let d2 = (dx * dx + dy * dy).max(1.0);
                let f = 9000.0 / d2;
                let d = d2.sqrt();
                let ux = dx / d * f;
                let uy = dy / d * f;
                fx[i] -= ux;
                fy[i] -= uy;
                fx[j] += ux;
                fy[j] += uy;
            }
        }
        for (a, b) in links {
            let dx = px[*b] - px[*a];
            let dy = py[*b] - py[*a];
            let d = (dx * dx + dy * dy).sqrt().max(0.01);
            let pull = (d - 90.0) * 0.02;
            let ux = dx / d * pull;
            let uy = dy / d * pull;
            fx[*a] += ux;
            fy[*a] += uy;
            fx[*b] -= ux;
            fy[*b] -= uy;
        }
        for i in 0..n {
            fx[i] -= px[i] * 0.012;
            fy[i] -= py[i] * 0.012;
            vx[i] = (vx[i] + fx[i] * 0.6) * 0.86;
            vy[i] = (vy[i] + fy[i] * 0.6) * 0.86;
            let speed = (vx[i] * vx[i] + vy[i] * vy[i]).sqrt();
            if speed > 24.0 {
                vx[i] = vx[i] / speed * 24.0;
                vy[i] = vy[i] / speed * 24.0;
            }
            px[i] = (px[i] + vx[i]).clamp(-width, width);
            py[i] = (py[i] + vy[i]).clamp(-height, height);
        }
    }

    let min_x = px.iter().copied().fold(f32::INFINITY, f32::min);
    let max_x = px.iter().copied().fold(f32::NEG_INFINITY, f32::max);
    let min_y = py.iter().copied().fold(f32::INFINITY, f32::min);
    let max_y = py.iter().copied().fold(f32::NEG_INFINITY, f32::max);
    let span_x = (max_x - min_x).max(1.0);
    let span_y = (max_y - min_y).max(1.0);

    for (i, node) in nodes.iter_mut().enumerate() {
        node.x = 0.12 + (px[i] - min_x) / span_x * 0.76;
        node.y = 0.12 + (py[i] - min_y) / span_y * 0.76;
    }
}

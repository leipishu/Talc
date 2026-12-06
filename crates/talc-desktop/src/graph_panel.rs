//! 图谱：铺满编辑区的视图，顶部过滤条 + 力导向画布。
//!
//! 对应原版 `GraphView.tsx`：搜索 / 标签 / 孤立 / 未解析 / 局部（1–3 跳）都通过
//! `talc-index::GraphQuery` 取数，布局在 `graph_layout.rs`。

use gpui_kit::{AnyElement, Context, MouseButton, div, prelude::*, px};

use crate::shell::icon;
use crate::workspace::Workspace;

const CANVAS_W: f32 = 860.0;
const CANVAS_H: f32 = 500.0;

impl Workspace {
    pub fn graph_view(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        if !self.graph_open {
            return None;
        }
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        macro_rules! pill {
            ($label:expr, $on:expr, $act:expr) => {{
                let on = $on;
                div()
                    .px(px(9.0))
                    .h(px(metrics.h_ctl - 6.0))
                    .flex()
                    .items_center()
                    .rounded(px(metrics.r_md))
                    .border_1()
                    .border_color(if on { colors.accent } else { colors.stroke })
                    .bg(if on { colors.bg_active } else { colors.bg_bar })
                    .text_size(px(metrics.fs_ui))
                    .text_color(if on { colors.text_1 } else { colors.text_2 })
                    .child($label)
                    .on_mouse_down(MouseButton::Left, $act)
            }};
        }
        macro_rules! zoom {
            ($name:expr, $act:expr) => {{
                div()
                    .p(px(5.0))
                    .rounded(px(6.0))
                    .hover(move |style| style.bg(colors.bg_hover))
                    .child(icon($name, 13.0, colors.text_2))
                    .on_mouse_down(MouseButton::Left, $act)
            }};
        }

        let mut bar = div()
            .flex()
            .flex_row()
            .items_center()
            .gap(px(6.0))
            .px(px(10.0))
            .py(px(6.0))
            .border_b(px(1.0))
            .border_color(colors.stroke)
            .bg(colors.bg_bar);

        bar = bar
            .child(match &self.graph_search_input {
                Some(input) => crate::widgets::field(input, colors, metrics, 160.0),
                None => div().into_any_element(),
            })
            .child(match &self.graph_tag_input {
                Some(input) => crate::widgets::field(input, colors, metrics, 118.0),
                None => div().into_any_element(),
            })
            .child(pill!(
                "孤立",
                self.graph_orphans,
                cx.listener(|this, _, _, cx| { this.toggle_graph_orphans(cx) })
            ))
            .child(pill!(
                "未解析",
                self.graph_unresolved,
                cx.listener(|this, _, _, cx| { this.toggle_graph_unresolved(cx) })
            ))
            .child(pill!(
                "局部",
                self.graph_focus.is_some(),
                cx.listener(|this, _, _, cx| { this.toggle_graph_local(cx) })
            ));

        if self.graph_focus.is_some() {
            for step in 1..=3 {
                let active = self.graph_depth == step;
                bar = bar.child(
                    div()
                        .px(px(7.0))
                        .h(px(metrics.h_ctl - 6.0))
                        .flex()
                        .items_center()
                        .rounded(px(metrics.r_md))
                        .border_1()
                        .border_color(if active { colors.accent } else { colors.stroke })
                        .bg(if active {
                            colors.bg_active
                        } else {
                            colors.bg_bar
                        })
                        .text_size(px(metrics.fs_ui))
                        .text_color(colors.text_2)
                        .child(step.to_string())
                        .on_mouse_down(
                            MouseButton::Left,
                            cx.listener(move |this, _, _, cx| this.set_graph_depth(step, cx)),
                        ),
                );
            }
        }

        let scale = self.graph_scale;
        bar = bar
            .child(div().flex_1())
            .child(
                div()
                    .px(px(6.0))
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_3)
                    .child(format!("{}%", (scale * 100.0).round() as i32)),
            )
            .child(zoom!(
                "IconMinus",
                cx.listener(|this, _, _, cx| this.zoom_graph(-0.15, cx))
            ))
            .child(zoom!(
                "IconPlus",
                cx.listener(|this, _, _, cx| this.zoom_graph(0.15, cx))
            ))
            .child(zoom!(
                "IconRefresh",
                cx.listener(|this, _, _, cx| this.reset_graph_view(cx))
            ))
            .child(zoom!(
                "IconX",
                cx.listener(|this, _, _, cx| this.close_graph(cx))
            ));

        let mut canvas = div()
            .relative()
            .w(px(CANVAS_W))
            .h(px(CANVAS_H))
            .bg(colors.bg_canvas);

        let edge_nodes = self.graph_nodes.clone();
        let edge_links = self.graph_links.clone();
        let stroke = colors.stroke_strong;
        canvas = canvas.child(div().absolute().inset_0().child(gpui_kit::canvas(
            move |_bounds, _window, _cx| (edge_nodes, edge_links),
            move |_bounds, (nodes, links), window, _cx| {
                for (from, to) in links {
                    let (Some(a), Some(b)) = (nodes.get(from), nodes.get(to)) else {
                        continue;
                    };
                    let (ax, ay) = scaled(a.x, a.y, scale);
                    let (bx, by) = scaled(b.x, b.y, scale);
                    let mut builder = gpui_kit::PathBuilder::stroke(px(1.0));
                    builder.move_to(gpui_kit::Point::new(px(ax * CANVAS_W), px(ay * CANVAS_H)));
                    builder.line_to(gpui_kit::Point::new(px(bx * CANVAS_W), px(by * CANVAS_H)));
                    if let Ok(path) = builder.build() {
                        window.paint_path(path, stroke);
                    }
                }
            },
        )));

        let active_id = self.active_relative_path();
        for node in &self.graph_nodes {
            let id = node.id.clone();
            let resolved = node.resolved;
            let active = active_id.as_deref() == Some(node.id.as_str());
            let size = (10.0 + node.degree as f32 * 2.2).min(24.0) * scale;
            let (x, y) = scaled(node.x, node.y, scale);
            let left = x * CANVAS_W - size / 2.0;
            let top = y * CANVAS_H - size / 2.0;

            canvas = canvas.child(
                div()
                    .absolute()
                    .left(px(left))
                    .top(px(top))
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(4.0))
                    .child(
                        div()
                            .w(px(size))
                            .h(px(size))
                            .rounded(px(size / 2.0))
                            .bg(if active {
                                colors.accent
                            } else if resolved {
                                colors.accent_soft
                            } else {
                                colors.bg_inset
                            })
                            .border_1()
                            .border_color(if resolved {
                                colors.accent
                            } else {
                                colors.text_3
                            }),
                    )
                    .child(
                        div()
                            .text_size(px(metrics.fs_meta))
                            .text_color(if active {
                                colors.text_1
                            } else if resolved {
                                colors.text_body
                            } else {
                                colors.text_3
                            })
                            .child(node.label.clone()),
                    )
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| {
                            if resolved {
                                this.open_graph_node(&id, cx);
                            }
                        }),
                    ),
            );
        }

        Some(
            div()
                .absolute()
                .inset_0()
                .flex()
                .flex_col()
                .bg(colors.bg_canvas)
                .child(bar)
                .child(
                    div()
                        .flex_1()
                        .flex()
                        .items_center()
                        .justify_center()
                        .overflow_hidden()
                        .child(canvas),
                )
                .child(
                    div()
                        .flex()
                        .flex_row()
                        .justify_between()
                        .px(px(10.0))
                        .py(px(4.0))
                        .border_t(px(1.0))
                        .border_color(colors.stroke)
                        .bg(colors.bg_bar)
                        .text_size(px(metrics.fs_meta))
                        .text_color(colors.text_3)
                        .child(format!(
                            "{} 个节点 · {} 条链接",
                            self.graph_nodes.len(),
                            self.graph_edges
                        ))
                        .child("点击节点打开 · 「局部」看当前笔记邻域"),
                )
                .into_any_element(),
        )
    }

    fn active_relative_path(&self) -> Option<String> {
        let root = self.vault.clone()?;
        let tab = self.active_tab()?;
        tab.path
            .strip_prefix(&root)
            .ok()
            .map(|path| path.to_string_lossy().replace('\\', "/"))
    }
}

fn scaled(x: f32, y: f32, scale: f32) -> (f32, f32) {
    (0.5 + (x - 0.5) * scale, 0.5 + (y - 0.5) * scale)
}

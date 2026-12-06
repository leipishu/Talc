//! 图谱面板（第一版）：环形布局的节点视图。
//!
//! 数据来自 `talc-index` 的 `Index::graph`（过滤与未解析节点都在 Rust 侧算好）；
//! 这一版只画节点与度数、点击打开笔记。边绘制与拖拽/缩放留后续，差异记入 `docs/visual-diff.md`。

use gpui_kit::{AnyElement, Context, MouseButton, div, prelude::*, px};

use crate::shell::icon;
use crate::workspace::Workspace;

const CANVAS_W: f32 = 860.0;
const CANVAS_H: f32 = 500.0;

impl Workspace {
    pub fn graph_overlay(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        if !self.graph_open {
            return None;
        }
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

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
                let mut builder = gpui_kit::PathBuilder::stroke(px(1.0));
                for (from, to) in links {
                    let (Some(a), Some(b)) = (nodes.get(from), nodes.get(to)) else {
                        continue;
                    };
                    builder.move_to(gpui_kit::Point::new(px(a.x * CANVAS_W), px(a.y * CANVAS_H)));
                    builder.line_to(gpui_kit::Point::new(px(b.x * CANVAS_W), px(b.y * CANVAS_H)));
                }
                if let Ok(path) = builder.build() {
                    window.paint_path(path, stroke);
                }
            },
        )));

        for node in &self.graph_nodes {
            let id = node.id.clone();
            let resolved = node.resolved;
            let size = (10.0 + node.degree as f32 * 2.5).min(24.0);
            let left = node.x * CANVAS_W - size / 2.0;
            let top = node.y * CANVAS_H - size / 2.0;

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
                            .bg(if resolved {
                                colors.accent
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
                            .text_color(if resolved {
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
                .bg(gpui_kit::rgba(0x00000066))
                .flex()
                .items_center()
                .justify_center()
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, _, cx| this.close_graph(cx)),
                )
                .child(
                    div()
                        .w_full()
                        .h_full()
                        .flex()
                        .flex_col()
                        .rounded(px(metrics.r_lg))
                        .bg(colors.bg_elevated)
                        .border_1()
                        .border_color(colors.stroke_strong)
                        .overflow_hidden()
                        .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                        .child(
                            div()
                                .flex()
                                .flex_row()
                                .items_center()
                                .justify_between()
                                .h(px(44.0))
                                .px(px(metrics.sp_4))
                                .border_b(px(1.0))
                                .border_color(colors.stroke)
                                .child(
                                    div()
                                        .flex()
                                        .flex_row()
                                        .items_center()
                                        .gap(px(metrics.sp_2))
                                        .child(icon("IconGraph", 14.0, colors.text_2))
                                        .child(
                                            div()
                                                .text_size(px(metrics.fs_ui_lg))
                                                .text_color(colors.text_1)
                                                .child("图谱"),
                                        )
                                        .child(
                                            div()
                                                .text_size(px(metrics.fs_meta))
                                                .text_color(colors.text_3)
                                                .child(format!(
                                                    "{} 个节点 · {} 条链接",
                                                    self.graph_nodes.len(),
                                                    self.graph_edges
                                                )),
                                        ),
                                )
                                .child(
                                    div()
                                        .p(px(metrics.sp_1))
                                        .rounded(px(metrics.r_sm))
                                        .hover(|style| style.bg(colors.bg_hover))
                                        .child(icon("IconX", 13.0, colors.text_2))
                                        .on_mouse_down(
                                            MouseButton::Left,
                                            cx.listener(|this, _, _, cx| this.close_graph(cx)),
                                        ),
                                ),
                        )
                        .child(
                            div().p(px(metrics.sp_4)).child(match &self.graph_error {
                                Some(error) => div()
                                    .text_size(px(metrics.fs_meta))
                                    .text_color(colors.text_3)
                                    .child(error.clone())
                                    .into_any_element(),
                                None => canvas.into_any_element(),
                            }),
                        )
                        .child(
                            div()
                                .px(px(metrics.sp_4))
                                .pb(px(metrics.sp_3))
                                .text_size(px(metrics.fs_meta))
                                .text_color(colors.text_3)
                                .child("点击节点打开笔记 · 布局按度数排列，边绘制与拖拽在后续补"),
                        ),
                )
                .into_any_element(),
        )
    }
}

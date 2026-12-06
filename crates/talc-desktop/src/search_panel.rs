//! 全文搜索面板：输入即查（`talc-index`），结果点击打开。
//!
//! 原 WebView 版是 `notes/search/SearchView.tsx` + `SearchToolbar` + `useSearchQuery`。
//! 这里先覆盖「全文搜索 + 结果列表 + 打开」；替换栏（ReplaceBar）与高亮在后续补充。

use gpui_kit::component::input::Input;
use gpui_kit::{AnyElement, Context, MouseButton, div, prelude::*, px};

use crate::shell::icon;
use crate::workspace::Workspace;

impl Workspace {
    pub fn search_overlay(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        if !self.search_open {
            return None;
        }
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        let mut list = div()
            .id("search-results")
            .flex_1()
            .h_full()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .gap(px(1.0));

        if self.search_results.is_empty() {
            list = list.child(
                div()
                    .p(px(metrics.sp_3))
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_3)
                    .child(
                        self.search_error
                            .clone()
                            .unwrap_or_else(|| "输入关键词开始搜索".into()),
                    ),
            );
        }

        for (path, line, text) in &self.search_results {
            let path = path.clone();
            let line = *line;
            list = list.child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(1.0))
                    .px(px(metrics.sp_2))
                    .py(px(5.0))
                    .rounded(px(metrics.r_sm))
                    .hover(|style| style.bg(colors.bg_hover))
                    .child(
                        div()
                            .flex()
                            .flex_row()
                            .gap(px(metrics.sp_2))
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child(path.clone())
                            .child(format!(":{line}")),
                    )
                    .child(
                        div()
                            .overflow_hidden()
                            .text_size(px(metrics.fs_ui))
                            .text_color(colors.text_body)
                            .child(text.clone()),
                    )
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| {
                            this.open_search_hit(&path, cx);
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
                .items_start()
                .justify_center()
                .pt(px(96.0))
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, _, cx| this.close_search(cx)),
                )
                .child(
                    div()
                        .w(px(680.0))
                        .h(px(480.0))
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
                                .gap(px(metrics.sp_2))
                                .h(px(44.0))
                                .px(px(metrics.sp_3))
                                .border_b(px(1.0))
                                .border_color(colors.stroke)
                                .child(icon("IconSearch", 14.0, colors.text_2))
                                .child(match &self.search_input {
                                    Some(input) => {
                                        div().flex_1().child(Input::new(input)).into_any_element()
                                    }
                                    None => div().flex_1().into_any_element(),
                                })
                                .child(
                                    div()
                                        .p(px(metrics.sp_1))
                                        .rounded(px(metrics.r_sm))
                                        .hover(|style| style.bg(colors.bg_hover))
                                        .child(icon("IconX", 13.0, colors.text_2))
                                        .on_mouse_down(
                                            MouseButton::Left,
                                            cx.listener(|this, _, _, cx| this.close_search(cx)),
                                        ),
                                ),
                        )
                        .child(
                            div()
                                .flex()
                                .flex_row()
                                .items_center()
                                .gap(px(metrics.sp_2))
                                .px(px(metrics.sp_3))
                                .py(px(metrics.sp_2))
                                .border_b(px(1.0))
                                .border_color(colors.stroke)
                                .child(match &self.replace_input {
                                    Some(input) => {
                                        div().flex_1().child(Input::new(input)).into_any_element()
                                    }
                                    None => div().flex_1().into_any_element(),
                                })
                                .child(
                                    div()
                                        .px(px(metrics.sp_2))
                                        .h(px(24.0))
                                        .flex()
                                        .items_center()
                                        .rounded(px(metrics.r_sm))
                                        .bg(colors.bg_inset)
                                        .text_size(px(metrics.fs_meta))
                                        .text_color(colors.text_2)
                                        .child("全部替换")
                                        .on_mouse_down(
                                            MouseButton::Left,
                                            cx.listener(|this, _, _, cx| this.replace_all(cx)),
                                        ),
                                )
                                .child(
                                    div()
                                        .text_size(px(metrics.fs_meta))
                                        .text_color(colors.text_3)
                                        .child(self.replace_message.clone().unwrap_or_default()),
                                ),
                        )
                        .child(list)
                        .child(
                            div()
                                .h(px(26.0))
                                .px(px(metrics.sp_3))
                                .flex()
                                .items_center()
                                .border_t(px(1.0))
                                .border_color(colors.stroke)
                                .text_size(px(metrics.fs_meta))
                                .text_color(colors.text_3)
                                .child(format!(
                                    "{} 处命中 · 显示 {}",
                                    self.search_total,
                                    self.search_results.len()
                                )),
                        ),
                )
                .into_any_element(),
        )
    }
}

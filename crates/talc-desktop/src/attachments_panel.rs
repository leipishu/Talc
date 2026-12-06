//! 附件面板：列出库内 `attachments/` 的文件，点击把链接插到当前笔记。
//!
//! 原 WebView 版通过 `save_attachment` 命令复制文件进库再插入链接；这一版先覆盖
//! 「从已有附件里挑一个插入」，粘贴/拖入文件的上传流程留后续。

use gpui_kit::{AnyElement, Context, MouseButton, div, prelude::*, px};

use crate::shell::icon;
use crate::theme::FONT_MONO;
use crate::workspace::Workspace;

impl Workspace {
    pub fn attachments_overlay(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        if !self.attachments_open {
            return None;
        }
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        let mut list = div()
            .id("attachments-list")
            .flex_1()
            .h_full()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .gap(px(2.0))
            .p(px(metrics.sp_2));

        if self.attachments.is_empty() {
            list = list.child(
                div()
                    .p(px(metrics.sp_2))
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_3)
                    .child(
                        self.attachments_error
                            .clone()
                            .unwrap_or_else(|| "库里还没有 attachments/ 文件".into()),
                    ),
            );
        }

        for (name, relative) in &self.attachments {
            let relative = relative.clone();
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
                            .text_size(px(metrics.fs_ui))
                            .text_color(colors.text_body)
                            .child(name.clone()),
                    )
                    .child(
                        div()
                            .font_family(FONT_MONO)
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child(relative.clone()),
                    )
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| this.insert_attachment(&relative, cx)),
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
                    cx.listener(|this, _, _, cx| this.close_attachments(cx)),
                )
                .child(
                    div()
                        .w(px(560.0))
                        .h(px(440.0))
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
                                .px(px(metrics.sp_3))
                                .border_b(px(1.0))
                                .border_color(colors.stroke)
                                .child(
                                    div()
                                        .flex()
                                        .flex_row()
                                        .items_center()
                                        .gap(px(metrics.sp_2))
                                        .child(icon("IconLinks", 14.0, colors.text_2))
                                        .child(
                                            div()
                                                .text_size(px(metrics.fs_ui_lg))
                                                .text_color(colors.text_1)
                                                .child("插入附件"),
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
                                            cx.listener(|this, _, _, cx| {
                                                this.close_attachments(cx)
                                            }),
                                        ),
                                ),
                        )
                        .child(list)
                        .child(
                            div()
                                .px(px(metrics.sp_3))
                                .py(px(metrics.sp_2))
                                .border_t(px(1.0))
                                .border_color(colors.stroke)
                                .text_size(px(metrics.fs_meta))
                                .text_color(colors.text_3)
                                .child("点击即把链接追加到当前笔记末尾，并立即保存"),
                        ),
                )
                .into_any_element(),
        )
    }
}

//! 新建笔记对话框：文件名 + 模板选择。
//!
//! 对应原 `templates/{NewNoteDialog,TemplateList}.tsx`。模板取自库内 `templates/` 目录
//! （`.md`），选中后整段作为新文件内容；不选就用标题空文档。

use gpui_kit::component::input::Input;
use gpui_kit::{AnyElement, Context, MouseButton, div, prelude::*, px};

use crate::shell::icon;
use crate::theme::FONT_MONO;
use crate::workspace::Workspace;

impl Workspace {
    pub fn new_note_overlay(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        if !self.new_note_open {
            return None;
        }
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        let mut templates = div()
            .id("template-list")
            .flex_1()
            .h_full()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .gap(px(2.0));

        if self.new_templates.is_empty() {
            templates = templates.child(
                div()
                    .p(px(metrics.sp_2))
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_3)
                    .child("库里没有 templates/ 模板，将创建空文档"),
            );
        }

        for (index, (name, content)) in self.new_templates.iter().enumerate() {
            let selected = self.new_template_selected == Some(index);
            let preview: String = content.lines().take(2).collect::<Vec<_>>().join(" ");
            templates = templates.child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(1.0))
                    .px(px(metrics.sp_2))
                    .py(px(5.0))
                    .rounded(px(metrics.r_sm))
                    .bg(if selected {
                        colors.bg_active
                    } else {
                        colors.bg_sidebar
                    })
                    .hover(|style| style.bg(colors.bg_hover))
                    .child(
                        div()
                            .text_size(px(metrics.fs_ui))
                            .text_color(if selected {
                                colors.text_1
                            } else {
                                colors.text_body
                            })
                            .child(name.clone()),
                    )
                    .child(
                        div()
                            .overflow_hidden()
                            .font_family(FONT_MONO)
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child(preview),
                    )
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| this.select_template(index, cx)),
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
                    cx.listener(|this, _, _, cx| this.close_new_note(cx)),
                )
                .child(
                    div()
                        .w(px(560.0))
                        .h(px(420.0))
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
                                        .child(icon("IconFolderPlus", 14.0, colors.text_2))
                                        .child(
                                            div()
                                                .text_size(px(metrics.fs_ui_lg))
                                                .text_color(colors.text_1)
                                                .child("新建笔记"),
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
                                            cx.listener(|this, _, _, cx| this.close_new_note(cx)),
                                        ),
                                ),
                        )
                        .child(
                            div()
                                .flex()
                                .flex_col()
                                .gap(px(metrics.sp_2))
                                .p(px(metrics.sp_3))
                                .child(match &self.new_note_input {
                                    Some(input) => {
                                        div().w_full().child(Input::new(input)).into_any_element()
                                    }
                                    None => div().into_any_element(),
                                })
                                .child(
                                    div()
                                        .text_size(px(metrics.fs_meta))
                                        .text_color(colors.text_3)
                                        .child("模板"),
                                )
                                .child(templates)
                                .child(
                                    div()
                                        .flex()
                                        .flex_row()
                                        .items_center()
                                        .justify_between()
                                        .child(
                                            div()
                                                .text_size(px(metrics.fs_meta))
                                                .text_color(colors.danger)
                                                .child(
                                                    self.new_note_error.clone().unwrap_or_default(),
                                                ),
                                        )
                                        .child(
                                            div()
                                                .px(px(metrics.sp_3))
                                                .h(px(26.0))
                                                .flex()
                                                .items_center()
                                                .rounded(px(metrics.r_sm))
                                                .bg(colors.accent)
                                                .text_size(px(metrics.fs_meta))
                                                .text_color(colors.accent_ink)
                                                .child("创建")
                                                .on_mouse_down(
                                                    MouseButton::Left,
                                                    cx.listener(|this, _, _, cx| {
                                                        this.create_note(cx)
                                                    }),
                                                ),
                                        ),
                                ),
                        ),
                )
                .into_any_element(),
        )
    }
}

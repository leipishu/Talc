//! 帮助面板：快捷键与核心概念。
//!
//! 对应原 `notes/help/HelpPanel.tsx` 与引导里的「概念提示」。内容静态，随快捷键变化更新。

use gpui_kit::{AnyElement, Context, MouseButton, div, prelude::*, px};

use crate::shell::icon;
use crate::workspace::Workspace;

const SHORTCUTS: [(&str, &str); 8] = [
    ("Ctrl + P", "快速切换文件"),
    ("Ctrl + Shift + F", "全文搜索"),
    ("Ctrl + ,", "设置"),
    ("Ctrl + W", "关闭当前标签"),
    ("Ctrl + S", "保存（编辑器内）"),
    ("Ctrl + B / I", "粗体 / 斜体（编辑器内）"),
    ("F5", "刷新文件树"),
    ("Alt + F4", "退出"),
];

const CONCEPTS: [(&str, &str); 4] = [
    ("阅读 / 混合 / 源码", "标签条右侧切换；混合是左编辑右预览。"),
    ("历史版本", "标题栏日历图标；保存覆盖前会自动留快照。"),
    ("Git 面板", "标题栏分支图标；看变更与最近提交。"),
    ("能力开关", "设置 → 能力，可关掉图谱/模板/书签/日记入口。"),
];

impl Workspace {
    pub fn help_overlay(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        if !self.help_open {
            return None;
        }
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        let mut body = div()
            .flex()
            .flex_col()
            .gap(px(metrics.sp_4))
            .py(px(metrics.sp_2));
        body = body.child(
            div()
                .flex()
                .flex_col()
                .gap(px(metrics.sp_1))
                .child(
                    div()
                        .text_size(px(metrics.fs_meta))
                        .text_color(colors.text_3)
                        .child("快捷键"),
                )
                .children(SHORTCUTS.map(|(key, action)| {
                    div()
                        .flex()
                        .flex_row()
                        .justify_between()
                        .py(px(3.0))
                        .child(
                            div()
                                .text_size(px(metrics.fs_ui))
                                .text_color(colors.text_body)
                                .child(action),
                        )
                        .child(
                            div()
                                .text_size(px(metrics.fs_meta))
                                .text_color(colors.text_2)
                                .child(key),
                        )
                })),
        );
        body = body.child(
            div()
                .flex()
                .flex_col()
                .gap(px(metrics.sp_1))
                .child(
                    div()
                        .text_size(px(metrics.fs_meta))
                        .text_color(colors.text_3)
                        .child("概念"),
                )
                .children(CONCEPTS.map(|(title, detail)| {
                    div()
                        .flex()
                        .flex_col()
                        .gap(px(1.0))
                        .py(px(3.0))
                        .child(
                            div()
                                .text_size(px(metrics.fs_ui))
                                .text_color(colors.text_1)
                                .child(title),
                        )
                        .child(
                            div()
                                .text_size(px(metrics.fs_meta))
                                .text_color(colors.text_3)
                                .child(detail),
                        )
                })),
        );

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
                    cx.listener(|this, _, _, cx| this.close_help(cx)),
                )
                .child(
                    div()
                        .w(px(560.0))
                        .max_h(px(560.0))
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
                                        .child(icon("IconHome", 14.0, colors.text_2))
                                        .child(
                                            div()
                                                .text_size(px(metrics.fs_ui_lg))
                                                .text_color(colors.text_1)
                                                .child("帮助"),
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
                                            cx.listener(|this, _, _, cx| this.close_help(cx)),
                                        ),
                                ),
                        )
                        .child(
                            div()
                                .id("help-scroll")
                                .flex_1()
                                .overflow_y_scroll()
                                .px(px(metrics.sp_4))
                                .child(body)
                                .pb(px(metrics.sp_3)),
                        ),
                )
                .into_any_element(),
        )
    }
}

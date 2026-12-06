//! 应用外壳。P3a 只画标题栏与主题预览，面板在 P3b 接入。

use gpui_kit::{
    AnyElement, Context, IntoElement, MouseButton, Render, Rgba, Window, div, prelude::*, px,
};
use talc_app::settings::ResolvedTheme;

use crate::theme::{FONT_MONO, FONT_SOURCE, FONT_UI, Theme};

pub struct Shell {
    theme: Theme,
}

impl Shell {
    pub fn new(theme: Theme) -> Shell {
        Shell { theme }
    }

    fn set_mode(&mut self, mode: ResolvedTheme, cx: &mut Context<Shell>) {
        self.theme = Theme::new(
            mode,
            self.theme.accent_name,
            self.theme.size,
            self.theme.width,
        );
        cx.notify();
    }

    fn title_bar(&self, cx: &mut Context<Shell>) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        div()
            .flex()
            .flex_row()
            .items_center()
            .justify_between()
            .h(px(metrics.h_bar))
            .px(px(metrics.sp_4))
            .bg(colors.titlebar_bg)
            .border_b(px(1.0))
            .border_color(colors.stroke)
            .child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(metrics.sp_2))
                    .child(
                        div()
                            .w(px(metrics.sp_2 + 2.0))
                            .h(px(metrics.sp_2 + 2.0))
                            .rounded(px(metrics.r_sm))
                            .bg(colors.accent),
                    )
                    .child(
                        div()
                            .text_size(px(metrics.fs_ui_lg))
                            .text_color(colors.text_1)
                            .child("Talc"),
                    )
                    .child(
                        div()
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child("GPUI 基座 · P3a"),
                    ),
            )
            .child(self.mode_switcher(cx))
            // 无系统标题栏时，拖动这块区域移动窗口
            .on_mouse_down(MouseButton::Left, |_, window, _| {
                window.start_window_move();
            })
    }

    fn mode_switcher(&self, cx: &mut Context<Shell>) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let current = self.theme.mode;

        let chip = |label: &'static str, mode: ResolvedTheme, cx: &mut Context<Shell>| {
            let active = current == mode;
            div()
                .px(px(metrics.sp_2))
                .h(px(metrics.h_ctl - 8.0))
                .flex()
                .items_center()
                .rounded(px(metrics.r_sm))
                .bg(if active {
                    colors.bg_active
                } else {
                    colors.bg_win
                })
                .text_size(px(metrics.fs_meta))
                .text_color(if active { colors.text_1 } else { colors.text_2 })
                .child(label)
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _, _, cx| this.set_mode(mode, cx)),
                )
        };

        div()
            .flex()
            .flex_row()
            .items_center()
            .gap(px(metrics.sp_1))
            .child(chip("深色", ResolvedTheme::Dark, cx))
            .child(chip("浅色", ResolvedTheme::Light, cx))
            .child(chip("米色", ResolvedTheme::Sepia, cx))
    }

    fn source_span(&self, text: &'static str, color: Rgba) -> AnyElement {
        let metrics = self.theme.metrics;
        div()
            .font_family(FONT_SOURCE)
            .text_size(px(metrics.fs_source))
            .text_color(color)
            .child(text)
            .into_any_element()
    }

    fn code_chip(&self) -> AnyElement {
        let metrics = self.theme.metrics;
        div()
            .font_family(FONT_MONO)
            .text_size(px(metrics.fs_code))
            .text_color(self.theme.code.string)
            .child("fn main()")
            .into_any_element()
    }

    fn source_sample(&self) -> impl IntoElement {
        let colors = self.theme.colors;
        let markdown = self.theme.markdown;
        let metrics = self.theme.metrics;

        div()
            .flex()
            .flex_row()
            .items_center()
            .gap(px(metrics.sp_3))
            .child(self.source_span("# 标题", markdown.hash))
            .child(self.source_span("**强调**", markdown.emphasis))
            .child(self.source_span("[链接]", markdown.link))
            .child(self.source_span("> 引用", markdown.quote))
            .child(self.code_chip())
            .child(
                div()
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_3)
                    .child("源码着色"),
            )
    }

    fn swatch(&self, color: Rgba, label: &'static str) -> AnyElement {
        let metrics = self.theme.metrics;
        div()
            .flex()
            .flex_col()
            .gap(px(metrics.sp_2))
            .items_center()
            .child(
                div()
                    .w(px(72.0))
                    .h(px(48.0))
                    .rounded(px(metrics.r_md))
                    .bg(color)
                    .border_1()
                    .border_color(self.theme.colors.stroke),
            )
            .child(
                div()
                    .text_size(px(metrics.fs_meta))
                    .text_color(self.theme.colors.text_2)
                    .child(label),
            )
            .into_any_element()
    }

    fn body(&self) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        div()
            .flex_1()
            .flex()
            .flex_col()
            .items_center()
            .justify_center()
            .gap(px(metrics.sp_6))
            .bg(colors.bg_canvas)
            .child(
                div()
                    .flex()
                    .flex_col()
                    .items_center()
                    .gap(px(metrics.sp_2))
                    .child(
                        div()
                            .text_size(px(metrics.fs_title))
                            .text_color(colors.text_1)
                            .child("Talc"),
                    )
                    .child(
                        div()
                            .text_size(px(metrics.fs_ui))
                            .text_color(colors.text_2)
                            .child("纯 Rust + GPUI 重写 · 无 WebView"),
                    )
                    .child(
                        div()
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child(format!(
                                "主题 {} · 字号 {:?} · 栏宽 {:?} · 字体 {}",
                                match self.theme.mode {
                                    ResolvedTheme::Dark => "深色",
                                    ResolvedTheme::Light => "浅色",
                                    ResolvedTheme::Sepia => "米色",
                                },
                                self.theme.size,
                                self.theme.width,
                                FONT_UI.split(',').next().unwrap_or(FONT_UI),
                            )),
                    ),
            )
            .child(self.source_sample())
            .child(
                div()
                    .flex()
                    .flex_row()
                    .gap(px(metrics.sp_4))
                    .child(self.swatch(colors.bg_win, "bg-win"))
                    .child(self.swatch(colors.bg_bar, "bg-bar"))
                    .child(self.swatch(colors.bg_canvas, "bg-canvas"))
                    .child(self.swatch(colors.accent, "accent"))
                    .child(self.swatch(colors.danger, "danger")),
            )
    }
}

impl Render for Shell {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        div()
            .size_full()
            .flex()
            .flex_col()
            .bg(colors.bg_win)
            .text_color(colors.text_1)
            .text_size(px(metrics.fs_ui))
            .child(self.title_bar(cx))
            .child(self.body())
    }
}

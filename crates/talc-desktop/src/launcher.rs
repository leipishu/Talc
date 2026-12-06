//! 启动台：最近一次写作 + 三个模式入口。
//!
//! 与原版 `src/ui/Launcher.tsx` 同一结构：居中 880px、hero、继续上次、模式卡、快捷键脚注。

use gpui_kit::{AnyElement, Context, MouseButton, div, prelude::*, px};
use talc_app::mode_session::ModeId;

use crate::app::{App, Route};
use crate::shell::icon;

const MODES: [(ModeId, Route); 3] = [
    (ModeId::Blog, Route::Blog),
    (ModeId::Notes, Route::Notes),
    (ModeId::Simple, Route::Simple),
];

fn base_name(path: &str) -> String {
    path.rsplit(['/', '\\'])
        .find(|part| !part.is_empty())
        .unwrap_or(path)
        .to_string()
}

impl App {
    pub fn launcher_page(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.notes.read(cx).theme.colors;
        let metrics = self.notes.read(cx).theme.metrics;

        let last = self.notes.read(cx).recent.last_opened();
        let mut recents: Vec<Option<String>> = Vec::with_capacity(MODES.len());
        for (mode, _) in MODES {
            recents.push(self.notes.read(cx).recent.recent_for(mode).first().cloned());
        }

        let mut page = div()
            .id("launcher-scroll")
            .flex_1()
            .overflow_y_scroll()
            .bg(colors.bg_canvas)
            .flex()
            .justify_center();

        let mut inner = div()
            .w(px(880.0))
            .px(px(32.0))
            .pt(px(64.0))
            .pb(px(48.0))
            .flex()
            .flex_col()
            .gap(px(24.0));

        inner = inner.child(
            div()
                .flex()
                .flex_col()
                .gap(px(8.0))
                .child(
                    div()
                        .text_size(px(30.0))
                        .text_color(colors.text_1)
                        .child("今天写点什么"),
                )
                .child(
                    div()
                        .text_size(px(metrics.fs_ui))
                        .text_color(colors.text_2)
                        .child("一份纯文本，三种呈现。打开仓库，或者从上次停下的地方继续。"),
                ),
        );

        if let Some((mode, path)) = last {
            let route = match mode {
                ModeId::Blog => Route::Blog,
                ModeId::Notes => Route::Notes,
                ModeId::Simple => Route::Simple,
            };
            inner = inner.child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(3.0))
                    .p(px(metrics.sp_4))
                    .rounded(px(metrics.r_lg))
                    .bg(colors.bg_elevated)
                    .border_1()
                    .border_color(colors.stroke)
                    .hover(move |style| style.border_color(colors.stroke_strong))
                    .child(
                        div()
                            .text_size(px(11.0))
                            .text_color(colors.text_3)
                            .child("继续上次"),
                    )
                    .child(
                        div()
                            .text_size(px(metrics.fs_ui_lg))
                            .text_color(colors.text_1)
                            .child(base_name(&path)),
                    )
                    .child(
                        div()
                            .flex()
                            .flex_row()
                            .justify_between()
                            .child(
                                div()
                                    .text_size(px(11.0))
                                    .text_color(colors.text_3)
                                    .child(format!("{} · {path}", App::mode_label(route))),
                            )
                            .child(
                                div()
                                    .text_size(px(11.0))
                                    .text_color(colors.accent)
                                    .child("打开 →"),
                            ),
                    )
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| this.enter(route, cx)),
                    ),
            );
        }

        let mut cards = div().flex().flex_row().gap(px(12.0));
        for (index, (_mode, route)) in MODES.into_iter().enumerate() {
            let recent = recents
                .get(index)
                .and_then(|item| item.as_ref())
                .map(|path| base_name(path))
                .unwrap_or_else(|| "还没有打开过".to_string());

            cards = cards.child(
                div()
                    .flex_1()
                    .flex()
                    .flex_col()
                    .gap(px(6.0))
                    .p(px(metrics.sp_4))
                    .rounded(px(metrics.r_lg))
                    .bg(colors.bg_elevated)
                    .border_1()
                    .border_color(colors.stroke)
                    .hover(move |style| style.border_color(colors.stroke_strong))
                    .child(
                        div()
                            .w(px(32.0))
                            .h(px(32.0))
                            .flex()
                            .items_center()
                            .justify_center()
                            .rounded(px(metrics.r_md))
                            .bg(colors.accent_soft)
                            .child(icon(App::mode_icon(route), 16.0, colors.accent)),
                    )
                    .child(
                        div()
                            .text_size(px(metrics.fs_ui_lg))
                            .text_color(colors.text_1)
                            .child(App::mode_label(route)),
                    )
                    .child(
                        div()
                            .text_size(px(11.5))
                            .text_color(colors.text_3)
                            .child(App::mode_blurb(route)),
                    )
                    .child(
                        div()
                            .text_size(px(11.0))
                            .text_color(colors.text_3)
                            .child(recent),
                    )
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| this.enter(route, cx)),
                    ),
            );
        }
        inner = inner.child(cards);

        inner = inner.child(
            div()
                .flex()
                .flex_row()
                .gap(px(16.0))
                .text_size(px(11.0))
                .text_color(colors.text_3)
                .child("Ctrl+K 命令面板")
                .child("Ctrl+, 设置")
                .child("Ctrl+Shift+F 沉浸写作"),
        );

        page = page.child(inner);
        page.into_any_element()
    }
}

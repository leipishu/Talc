//! 博客 / 简单 / 启动台共用的 40px 标题栏与模式菜单。
//!
//! 笔记模式不套这一层：它有自己的顶栏（P4-4 重做）。整条栏都可拖动，
//! 所有按钮在点击时阻止冒泡，避免「点按钮顺带拖窗口」。

use gpui_kit::{AnyElement, Context, MouseButton, div, prelude::*, px};

use crate::app::{App, Route};
use crate::shell::icon;
use talc_app::mode_session::ViewMode;
use talc_app::settings::ResolvedTheme;

impl App {
    pub fn titlebar(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.notes.read(cx).theme.colors;
        let metrics = self.notes.read(cx).theme.metrics;
        let route = self.route;
        let label = App::mode_label(route);

        let mut right = div().flex().flex_row().items_center().gap(px(2.0));

        if let Some(view) = self.shell_view(route, cx) {
            let mut seg = div()
                .flex()
                .flex_row()
                .gap(px(1.0))
                .p(px(2.0))
                .rounded(px(8.0))
                .bg(colors.bg_inset);

            for option in shell_views() {
                let active = option == view;
                seg = seg.child(
                    div()
                        .px(px(11.0))
                        .h(px(22.0))
                        .flex()
                        .items_center()
                        .rounded(px(6.0))
                        .bg(if active {
                            colors.bg_active
                        } else {
                            colors.bg_inset
                        })
                        .text_size(px(12.0))
                        .text_color(if active { colors.text_1 } else { colors.text_2 })
                        .hover(move |style| style.text_color(colors.text_1))
                        .child(view_label(option))
                        .on_mouse_down(
                            MouseButton::Left,
                            cx.listener(move |this, _, _, cx| {
                                cx.stop_propagation();
                                this.set_shell_view(route, option, cx);
                            }),
                        ),
                );
            }
            right = right.child(seg).child(div().w(px(4.0)));
        }

        let theme = self.notes.read(cx).theme.mode;
        let theme_icon = match theme {
            ResolvedTheme::Dark => "IconMoon",
            _ => "IconSun",
        };
        let next_theme = match theme {
            ResolvedTheme::Dark => ResolvedTheme::Light,
            ResolvedTheme::Light => ResolvedTheme::Sepia,
            ResolvedTheme::Sepia => ResolvedTheme::Dark,
        };

        right = right
            .child(
                icon_chip(theme_icon, colors.text_2, colors.bg_hover).on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _, _, cx| {
                        cx.stop_propagation();
                        this.notes.update(cx, |workspace, _| {
                            workspace.set_theme_mode(next_theme);
                        });
                        cx.notify();
                    }),
                ),
            )
            .child(
                icon_chip("IconGear", colors.text_2, colors.bg_hover).on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, _, cx| {
                        cx.stop_propagation();
                        // 设置中心目前挂在笔记工作区上；P4-2 抽成全局浮层后这里就不再切模式。
                        this.notes
                            .update(cx, |workspace, cx| workspace.open_settings(cx));
                        this.enter(Route::Notes, cx);
                    }),
                ),
            )
            .child(self.window_buttons(cx));

        div()
            .flex()
            .flex_row()
            .items_center()
            .h(px(metrics.h_bar))
            .px(px(10.0))
            .gap(px(6.0))
            .bg(colors.titlebar_bg)
            .border_b(px(1.0))
            .border_color(colors.stroke)
            .child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(7.0))
                    .child(
                        div()
                            .w(px(10.0))
                            .h(px(10.0))
                            .rounded(px(metrics.r_sm))
                            .bg(colors.accent),
                    )
                    .child(
                        div()
                            .text_size(px(13.0))
                            .text_color(colors.text_1)
                            .child("Talc"),
                    ),
            )
            .child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(6.0))
                    .h(px(metrics.h_ctl))
                    .px(px(8.0))
                    .rounded(px(metrics.r_md))
                    .text_size(px(12.5))
                    .text_color(colors.text_1)
                    .hover(move |style| style.bg(colors.bg_hover))
                    .child(label)
                    .child(icon("IconChevronDown", 10.0, colors.text_3))
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|this, _, _, cx| {
                            cx.stop_propagation();
                            this.menu_open = !this.menu_open;
                            cx.notify();
                        }),
                    ),
            )
            .child(div().flex_1())
            .child(right)
            .on_mouse_down(MouseButton::Left, |_, window, _| {
                crate::window_drag::start_drag(window)
            })
            .into_any_element()
    }

    pub fn mode_menu_overlay(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.notes.read(cx).theme.colors;
        let metrics = self.notes.read(cx).theme.metrics;
        let current = self.route;

        let mut popup = div()
            .absolute()
            .left(px(72.0))
            .top(px(44.0))
            .w(px(236.0))
            .p(px(5.0))
            .flex()
            .flex_col()
            .gap(px(1.0))
            .rounded(px(metrics.r_lg))
            .bg(colors.bg_elevated)
            .border_1()
            .border_color(colors.stroke_strong)
            .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation());

        for route in [Route::Home, Route::Blog, Route::Notes, Route::Simple] {
            let active = route == current;
            let is_home = route == Route::Home;
            popup = popup.child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(8.0))
                    .px(px(8.0))
                    .py(px(6.0))
                    .rounded(px(metrics.r_sm))
                    .bg(if active {
                        colors.bg_active
                    } else {
                        colors.bg_elevated
                    })
                    .hover(move |style| style.bg(colors.bg_hover))
                    .child(icon(App::mode_icon(route), 14.0, colors.text_2))
                    .child(
                        div()
                            .flex_1()
                            .flex()
                            .flex_col()
                            .gap(px(1.0))
                            .child(
                                div()
                                    .text_size(px(12.5))
                                    .text_color(colors.text_1)
                                    .child(App::mode_label(route)),
                            )
                            .when(!is_home, |el| {
                                el.child(
                                    div()
                                        .text_size(px(11.0))
                                        .text_color(colors.text_3)
                                        .child(App::mode_blurb(route)),
                                )
                            }),
                    )
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| {
                            cx.stop_propagation();
                            this.enter(route, cx);
                        }),
                    ),
            );
            if is_home {
                popup = popup.child(div().h(px(1.0)).my(px(4.0)).bg(colors.stroke));
            }
        }

        div()
            .absolute()
            .inset_0()
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(|this, _, _, cx| {
                    this.menu_open = false;
                    cx.notify();
                }),
            )
            .child(popup)
            .into_any_element()
    }

    fn window_buttons(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.notes.read(cx).theme.colors;
        let metrics = self.notes.read(cx).theme.metrics;

        let button = move |name: &'static str| {
            div()
                .w(px(30.0))
                .h(px(metrics.h_ctl - 6.0))
                .flex()
                .items_center()
                .justify_center()
                .rounded(px(metrics.r_sm))
                .hover(move |style| style.bg(colors.bg_hover))
                .child(icon(name, 14.0, colors.text_2))
        };

        div()
            .flex()
            .flex_row()
            .items_center()
            .gap(px(metrics.sp_1))
            .child(
                button("IconMinus").on_mouse_down(MouseButton::Left, |_, window, cx| {
                    cx.stop_propagation();
                    window.minimize_window();
                }),
            )
            .child(
                button("IconSquare").on_mouse_down(MouseButton::Left, |_, window, cx| {
                    cx.stop_propagation();
                    window.zoom_window();
                }),
            )
            .child(
                button("IconX").on_mouse_down(MouseButton::Left, |_, window, cx| {
                    cx.stop_propagation();
                    window.remove_window();
                }),
            )
            .into_any_element()
    }
}

fn icon_chip(name: &'static str, color: gpui_kit::Rgba, hover: gpui_kit::Rgba) -> gpui_kit::Div {
    div()
        .p(px(6.0))
        .rounded(px(6.0))
        .hover(move |style| style.bg(hover))
        .child(icon(name, 14.0, color))
}

fn view_label(view: ViewMode) -> &'static str {
    match view {
        ViewMode::Wysiwyg => "直观",
        ViewMode::Hybrid => "混合",
        ViewMode::Source => "源码",
    }
}

fn shell_views() -> [ViewMode; 3] {
    [ViewMode::Wysiwyg, ViewMode::Hybrid, ViewMode::Source]
}

//! 应用外壳：标题栏、活动条、文件树、标签条、正文与状态栏。
//!
//! P3b 的范围：把笔记模式的主界面用 GPUI 画出来并接通真实文件。
//! 分屏、命令面板搜索框、右键菜单与拖拽属于 P3c/P4（见 `docs/ui-component-map.md`）。

use gpui_kit::{Context, IntoElement, MouseButton, Render, Window, div, prelude::*, px};
use talc_app::settings::ResolvedTheme;

use crate::theme::{FONT_MONO, FONT_SOURCE};
use crate::workspace::{FileNode, Workspace};

impl Render for Workspace {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let font = self.font();

        div()
            .size_full()
            .flex()
            .flex_col()
            .bg(colors.bg_win)
            .text_color(colors.text_1)
            .text_size(px(metrics.fs_ui))
            .font_family(font)
            .child(self.title_bar(cx))
            .child(
                div()
                    .flex()
                    .flex_row()
                    .flex_1()
                    .overflow_hidden()
                    .child(self.ribbon())
                    .child(self.sidebar(cx))
                    .child(self.main_area(cx)),
            )
            .child(self.status_bar())
            .children(self.quick_open_overlay(cx))
    }
}

impl Workspace {
    fn title_bar(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let vault_name = self.vault_name();

        div()
            .flex()
            .flex_row()
            .items_center()
            .h(px(metrics.h_bar))
            .px(px(metrics.sp_3))
            .gap(px(metrics.sp_2))
            .bg(colors.titlebar_bg)
            .border_b(px(1.0))
            .border_color(colors.stroke)
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(metrics.sp_2))
                    .child(
                        div()
                            .w(px(10.0))
                            .h(px(10.0))
                            .rounded(px(metrics.r_sm))
                            .bg(colors.accent),
                    )
                    .child(
                        div()
                            .text_size(px(metrics.fs_ui_lg))
                            .text_color(colors.text_1)
                            .child("Talc"),
                    ),
            )
            .child(
                div()
                    .flex_1()
                    .flex()
                    .items_center()
                    .justify_center()
                    .child(
                        div()
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child(vault_name),
                    )
                    .on_mouse_down(MouseButton::Left, |_, window, _| {
                        window.start_window_move();
                    }),
            )
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(metrics.sp_1))
                    .child(
                        div()
                            .px(px(metrics.sp_2))
                            .h(px(metrics.h_ctl - 6.0))
                            .flex()
                            .items_center()
                            .rounded(px(metrics.r_sm))
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_2)
                            .hover(|style| style.bg(colors.bg_hover))
                            .child("快速打开")
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, _, cx| {
                                    this.quick_open();
                                    cx.notify();
                                }),
                            ),
                    )
                    .child(self.theme_chip(cx)),
            )
            .child(self.window_controls())
    }

    fn theme_chip(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let current = self.theme.mode;
        let label = match current {
            ResolvedTheme::Dark => "深色",
            ResolvedTheme::Light => "浅色",
            ResolvedTheme::Sepia => "米色",
        };
        let next = match current {
            ResolvedTheme::Dark => ResolvedTheme::Light,
            ResolvedTheme::Light => ResolvedTheme::Sepia,
            ResolvedTheme::Sepia => ResolvedTheme::Dark,
        };

        div()
            .px(px(metrics.sp_2))
            .h(px(metrics.h_ctl - 6.0))
            .flex()
            .items_center()
            .rounded(px(metrics.r_sm))
            .bg(colors.bg_active)
            .text_size(px(metrics.fs_meta))
            .text_color(colors.text_1)
            .child(label)
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(move |this, _, _, cx| {
                    this.set_theme_mode(next);
                    cx.notify();
                }),
            )
    }

    fn window_controls(&self) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        let button = move |glyph: &'static str| {
            div()
                .w(px(30.0))
                .h(px(metrics.h_ctl - 6.0))
                .flex()
                .items_center()
                .justify_center()
                .rounded(px(metrics.r_sm))
                .text_color(colors.text_2)
                .hover(move |style| style.bg(colors.bg_hover))
                .child(glyph)
        };

        div()
            .flex()
            .items_center()
            .gap(px(metrics.sp_1))
            .child(
                button("–").on_mouse_down(MouseButton::Left, |_, window, cx| {
                    cx.stop_propagation();
                    window.minimize_window();
                }),
            )
            .child(
                button("▢").on_mouse_down(MouseButton::Left, |_, window, cx| {
                    cx.stop_propagation();
                    window.zoom_window();
                }),
            )
            .child(
                button("×").on_mouse_down(MouseButton::Left, |_, window, cx| {
                    cx.stop_propagation();
                    window.remove_window();
                }),
            )
    }

    fn ribbon(&self) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        let entry = move |label: &'static str, active: bool| {
            div()
                .w(px(44.0))
                .h(px(44.0))
                .flex()
                .items_center()
                .justify_center()
                .rounded(px(metrics.r_md))
                .bg(if active {
                    colors.bg_active
                } else {
                    colors.bg_sidebar
                })
                .text_size(px(metrics.fs_meta))
                .text_color(if active { colors.text_1 } else { colors.text_3 })
                .child(label)
        };

        div()
            .w(px(56.0))
            .h_full()
            .flex()
            .flex_col()
            .items_center()
            .gap(px(metrics.sp_2))
            .py(px(metrics.sp_3))
            .bg(colors.bg_sidebar)
            .border_r(px(1.0))
            .border_color(colors.stroke)
            .child(entry("文件", true))
            .child(entry("搜索", false))
            .child(entry("标签", false))
            .child(entry("书签", false))
            .child(entry("图谱", false))
    }

    fn sidebar(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let width = self.sidebar_width;
        let has_vault = self.vault.is_some();

        let mut list = div()
            .id("tree-scroll")
            .flex()
            .flex_col()
            .overflow_y_scroll();

        for node in self.visible_nodes() {
            list = list.child(self.tree_row(node, cx));
        }

        div()
            .w(px(width))
            .h_full()
            .flex()
            .flex_col()
            .bg(colors.bg_sidebar)
            .border_r(px(1.0))
            .border_color(colors.stroke)
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .h(px(metrics.h_bar))
                    .px(px(metrics.sp_3))
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_3)
                    .child("文件")
                    .child(if has_vault { "F5 刷新" } else { "" }),
            )
            .child(list)
    }

    fn tree_row(&self, node: FileNode, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let indent = 8.0 + (node.depth as f32) * 12.0;
        let is_dir = node.is_dir;
        let collapsed = self.collapsed.contains(&node.path);
        let active = self
            .active_tab()
            .map(|tab| tab.path == node.path)
            .unwrap_or(false);
        let path = node.path.clone();
        let glyph = if is_dir {
            if collapsed { "▸" } else { "▾" }
        } else {
            "·"
        };

        div()
            .flex()
            .flex_row()
            .items_center()
            .h(px(24.0))
            .pl(px(indent))
            .pr(px(metrics.sp_2))
            .gap(px(metrics.sp_2))
            .mx(px(metrics.sp_1))
            .rounded(px(metrics.r_sm))
            .bg(if active {
                colors.bg_active
            } else {
                colors.bg_sidebar
            })
            .text_size(px(metrics.fs_ui))
            .text_color(if is_dir {
                colors.text_2
            } else if active {
                colors.text_1
            } else {
                colors.text_body
            })
            .hover(move |style| style.bg(colors.bg_hover))
            .child(div().w(px(12.0)).text_color(colors.text_3).child(glyph))
            .child(div().overflow_hidden().child(node.name))
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(move |this, _, _, cx| {
                    if is_dir {
                        this.toggle_dir(&path, cx);
                    } else {
                        this.open_path(&path, cx);
                    }
                }),
            )
    }

    fn main_area(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = self.theme.colors;

        div()
            .flex_1()
            .h_full()
            .flex()
            .flex_col()
            .bg(colors.bg_canvas)
            .overflow_hidden()
            .child(self.tab_strip(cx))
            .child(self.content())
    }

    fn tab_strip(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        let mut strip = div()
            .flex()
            .flex_row()
            .items_center()
            .h(px(metrics.h_bar))
            .px(px(metrics.sp_2))
            .gap(px(metrics.sp_1))
            .bg(colors.bg_bar)
            .border_b(px(1.0))
            .border_color(colors.stroke);

        for (index, tab) in self.tabs.iter().enumerate() {
            let active = index == self.active;
            let title = tab.title.clone();
            strip = strip.child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(metrics.sp_2))
                    .px(px(metrics.sp_2))
                    .h(px(metrics.h_ctl))
                    .rounded(px(metrics.r_sm))
                    .bg(if active {
                        colors.bg_canvas
                    } else {
                        colors.bg_bar
                    })
                    .text_size(px(metrics.fs_ui))
                    .text_color(if active { colors.text_1 } else { colors.text_2 })
                    .child(div().child(title))
                    .child(div().text_color(colors.text_3).child("×").on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| {
                            this.close_tab(index, cx);
                        }),
                    ))
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| {
                            this.activate(index, cx);
                        }),
                    ),
            );
        }

        strip.child(div().flex_1()).child(
            div()
                .px(px(metrics.sp_2))
                .text_size(px(metrics.fs_meta))
                .text_color(colors.text_3)
                .child("+")
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, _, cx| {
                        this.quick_open();
                        cx.notify();
                    }),
                ),
        )
    }

    fn content(&self) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let measure = metrics.measure;

        match self.active_tab() {
            None => div()
                .flex_1()
                .flex()
                .flex_col()
                .items_center()
                .justify_center()
                .gap(px(metrics.sp_2))
                .child(
                    div()
                        .text_size(px(metrics.fs_ui_lg))
                        .text_color(colors.text_2)
                        .child("没有打开的标签"),
                )
                .child(
                    div()
                        .text_size(px(metrics.fs_meta))
                        .text_color(colors.text_3)
                        .child("用左侧文件树或「快速打开」开始"),
                )
                .into_any_element(),
            Some(tab) => {
                let text = tab.text.clone();
                div()
                    .id("doc-scroll")
                    .flex_1()
                    .overflow_y_scroll()
                    .child(
                        div()
                            .w(px(measure))
                            .max_w_full()
                            .mx_auto()
                            .px(px(metrics.sp_6))
                            .py(px(metrics.sp_8))
                            .font_family(FONT_SOURCE)
                            .text_size(px(metrics.fs_body))
                            .line_height(px(metrics.fs_body * metrics.lh_source))
                            .text_color(colors.text_body)
                            .child(text),
                    )
                    .into_any_element()
            }
        }
    }

    fn status_bar(&self) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let (path, words) = match self.active_tab() {
            Some(tab) => (
                tab.path.to_string_lossy().to_string(),
                Workspace::word_count(&tab.text),
            ),
            None => ("—".to_string(), 0),
        };
        let notice = self.notice.clone().unwrap_or(path);

        div()
            .flex()
            .flex_row()
            .items_center()
            .justify_between()
            .h(px(26.0))
            .px(px(metrics.sp_3))
            .bg(colors.bg_bar)
            .border_t(px(1.0))
            .border_color(colors.stroke)
            .text_size(px(metrics.fs_meta))
            .text_color(colors.text_3)
            .child(div().overflow_hidden().font_family(FONT_MONO).child(notice))
            .child(div().child(format!("{words} 字")))
    }

    fn quick_open_overlay(&self, cx: &mut Context<Self>) -> Option<impl IntoElement> {
        if !self.quick_open {
            return None;
        }
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let items: Vec<FileNode> = self.quick_open_items.clone();

        let mut list = div().flex().flex_col().gap(px(2.0));
        for node in items {
            let path = node.path.clone();
            let title = node.name.clone();
            list = list.child(
                div()
                    .h(px(30.0))
                    .px(px(metrics.sp_2))
                    .flex()
                    .items_center()
                    .rounded(px(metrics.r_sm))
                    .text_size(px(metrics.fs_ui))
                    .text_color(colors.text_body)
                    .hover(move |style| style.bg(colors.bg_hover))
                    .child(title)
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| {
                            this.open_path(&path, cx);
                            this.close_quick_open();
                            cx.notify();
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
                .pt(px(120.0))
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, _, cx| {
                        this.close_quick_open();
                        cx.notify();
                    }),
                )
                .child(
                    div()
                        .w(px(520.0))
                        .max_h(px(360.0))
                        .flex()
                        .flex_col()
                        .gap(px(metrics.sp_2))
                        .p(px(metrics.sp_3))
                        .rounded(px(metrics.r_lg))
                        .bg(colors.bg_elevated)
                        .border_1()
                        .border_color(colors.stroke_strong)
                        .child(
                            div()
                                .text_size(px(metrics.fs_meta))
                                .text_color(colors.text_3)
                                .child("最近打开"),
                        )
                        .child(list)
                        .on_mouse_down(MouseButton::Left, |_, _, cx| {
                            cx.stop_propagation();
                        }),
                ),
        )
    }
}

//! 应用外壳：标题栏、活动条、文件树、标签条、正文与状态栏。
//!
//! P3b 的范围：把笔记模式的主界面用 GPUI 画出来并接通真实文件。
//! 分屏、命令面板搜索框、右键菜单与拖拽属于 P3c/P4（见 `docs/ui-component-map.md`）。

use gpui_kit::component::input::{Editor, EditorState, Input};
use gpui_kit::{
    AnyElement, Context, Entity, IntoElement, MouseButton, Render, Window, div, prelude::*, px,
};
use talc_app::settings::ResolvedTheme;

use crate::markdown::{Block, InlineStyle, inline_spans, parse_blocks};
use crate::theme::{FONT_MONO, FONT_SOURCE, FONT_UI};
use crate::workspace::{FileNode, ReadMode, SideView, Workspace};

impl Render for Workspace {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        if self.focus.is_none() {
            let handle = cx.focus_handle();
            window.focus(&handle, cx);
            self.focus = Some(handle);
        }
        let focus = match self.focus.clone() {
            Some(handle) => handle,
            None => cx.focus_handle(),
        };
        self.sync_component_theme(cx);
        if self.graph_open {
            self.sync_graph_inputs(window, cx);
        }
        // 截图用：TALC_PALETTE=1 启动即打开快速切换。
        if std::env::var("TALC_PALETTE").is_ok() && !self.quick_open {
            self.quick_open(window, cx);
        }
        if std::env::var("TALC_ATTACHMENTS").is_ok() && !self.attachments_open {
            self.open_attachments(cx);
        }
        if std::env::var("TALC_GRAPH").is_ok() && !self.graph_open {
            self.open_graph(cx);
        }
        if std::env::var("TALC_HELP").is_ok() && !self.help_open {
            self.open_help(cx);
        }
        if std::env::var("TALC_NEW").is_ok() && !self.new_note_open {
            self.open_new_note(window, cx);
        }
        if std::env::var("TALC_SEARCH").is_ok() && !self.search_open {
            self.open_search(window, cx);
        }
        if std::env::var("TALC_SNAPSHOTS").is_ok() && !self.snapshots_open {
            self.open_snapshots(cx);
        }
        if std::env::var("TALC_GIT").is_ok() && !self.git_panel_open {
            self.toggle_git(cx);
        }
        if std::env::var("TALC_SETTINGS").is_ok() && !self.settings_open {
            self.open_settings(cx);
        }
        let editor = self.editor_for(window, cx);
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
            .track_focus(&focus)
            .on_key_down(
                cx.listener(|this, event: &gpui_kit::KeyDownEvent, window, cx| {
                    this.handle_shortcut(event, window, cx)
                }),
            )
            .child(self.title_bar(cx))
            .child(
                div()
                    .flex()
                    .flex_row()
                    .flex_1()
                    .overflow_hidden()
                    .child(self.ribbon(cx))
                    .when(self.side_open, |el| el.child(self.sidebar(cx)))
                    .child(self.main_area(cx, &editor))
                    .when(self.aside_open, |el| el.child(self.aside(cx)))
                    .children(self.git_panel(cx)),
            )
            .child(self.status_bar_view())
            .children(self.settings_overlay(cx))
            .children(self.attachments_overlay(cx))
            .children(self.help_overlay(cx))
            .children(self.new_note_overlay(cx))
            .children(self.snapshots_overlay(cx))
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
                    .flex_row()
                    .items_center()
                    .justify_center()
                    .child(
                        div()
                            .flex()
                            .flex_row()
                            .items_center()
                            .gap(px(6.0))
                            .h(px(metrics.h_ctl))
                            .px(px(8.0))
                            .rounded(px(metrics.r_md))
                            .hover(|style| style.bg(colors.bg_hover))
                            .child(
                                div()
                                    .text_size(px(12.5))
                                    .text_color(colors.text_1)
                                    .child("笔记"),
                            )
                            .when(!vault_name.is_empty(), |el| {
                                el.child(
                                    div()
                                        .text_size(px(11.5))
                                        .text_color(colors.text_3)
                                        .child(vault_name.clone()),
                                )
                            })
                            .child(icon("IconChevronDown", 10.0, colors.text_3))
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, _, cx| {
                                    cx.stop_propagation();
                                    this.request_menu(cx);
                                }),
                            ),
                    ),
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
                            .gap(px(4.0))
                            .rounded(px(metrics.r_sm))
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_2)
                            .hover(|style| style.bg(colors.bg_hover))
                            .child(icon("IconHome", 12.0, colors.text_3))
                            .child("主页")
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, _, cx| {
                                    cx.stop_propagation();
                                    this.request_home(cx);
                                }),
                            ),
                    )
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
                                cx.listener(|this, _, window, cx| {
                                    cx.stop_propagation();
                                    this.quick_open(window, cx);
                                    cx.notify();
                                }),
                            ),
                    )
                    .child(
                        div()
                            .p(px(metrics.sp_1))
                            .rounded(px(metrics.r_sm))
                            .hover(|style| style.bg(colors.bg_hover))
                            .child(icon("IconGear", 14.0, colors.text_2))
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, _, cx| this.open_settings(cx)),
                            ),
                    )
                    .child(
                        div()
                            .p(px(metrics.sp_1))
                            .rounded(px(metrics.r_sm))
                            .hover(|style| style.bg(colors.bg_hover))
                            .child(icon("IconHome", 14.0, colors.text_2))
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, _, cx| {
                                    cx.stop_propagation();
                                    this.open_help(cx)
                                }),
                            ),
                    )
                    .child(
                        div()
                            .p(px(metrics.sp_1))
                            .rounded(px(metrics.r_sm))
                            .hover(|style| style.bg(colors.bg_hover))
                            .child(icon("IconGit", 14.0, colors.text_2))
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, _, cx| {
                                    cx.stop_propagation();
                                    this.toggle_git(cx)
                                }),
                            ),
                    )
                    .child(
                        div()
                            .p(px(metrics.sp_1))
                            .rounded(px(metrics.r_sm))
                            .hover(|style| style.bg(colors.bg_hover))
                            .child(icon("IconSearch", 14.0, colors.text_2))
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, window, cx| {
                                    cx.stop_propagation();
                                    this.open_search(window, cx)
                                }),
                            ),
                    )
                    .child(
                        div()
                            .p(px(metrics.sp_1))
                            .rounded(px(metrics.r_sm))
                            .hover(|style| style.bg(colors.bg_hover))
                            .child(icon("IconCalendar", 14.0, colors.text_2))
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, _, cx| {
                                    cx.stop_propagation();
                                    this.open_snapshots(cx)
                                }),
                            ),
                    )
                    .child(
                        div()
                            .p(px(metrics.sp_1))
                            .rounded(px(metrics.r_sm))
                            .hover(|style| style.bg(colors.bg_hover))
                            .child(icon("IconLinks", 14.0, colors.text_2))
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, _, cx| {
                                    cx.stop_propagation();
                                    this.open_attachments(cx)
                                }),
                            ),
                    )
                    .child(self.theme_chip(cx)),
            )
            .child(self.window_controls())
            .on_mouse_down(MouseButton::Left, |_, window, _| {
                crate::window_drag::start_drag(window)
            })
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
                    cx.stop_propagation();
                    this.set_theme_mode(next);
                    cx.notify();
                }),
            )
    }

    fn window_controls(&self) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        let button = move |name: &'static str| {
            div()
                .w(px(30.0))
                .h(px(metrics.h_ctl - 6.0))
                .flex()
                .items_center()
                .justify_center()
                .rounded(px(metrics.r_sm))
                .text_color(colors.text_2)
                .hover(move |style| style.bg(colors.bg_hover))
                .child(icon(name, 14.0, colors.text_2))
        };

        div()
            .flex()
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
    }

    fn ribbon(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let side_view = self.side_view;
        let side_open = self.side_open;
        let graph_open = self.graph_open;
        let aside_open = self.aside_open;

        let entry = move |name: &'static str, label: &'static str, active: bool| {
            div()
                .w(px(44.0))
                .h(px(46.0))
                .flex()
                .flex_col()
                .items_center()
                .justify_center()
                .gap(px(2.0))
                .rounded(px(metrics.r_md))
                .bg(if active {
                    colors.bg_active
                } else {
                    colors.bg_sidebar
                })
                .text_size(px(metrics.fs_meta))
                .text_color(if active { colors.text_1 } else { colors.text_3 })
                .child(icon(
                    name,
                    16.0,
                    if active { colors.accent } else { colors.text_2 },
                ))
                .child(label)
        };

        // 还没移植的入口不假装能点：灰掉，不加 hover，也不挂点击。
        let disabled = move |name: &'static str, label: &'static str| {
            div()
                .w(px(44.0))
                .h(px(46.0))
                .flex()
                .flex_col()
                .items_center()
                .justify_center()
                .gap(px(2.0))
                .rounded(px(metrics.r_md))
                .bg(colors.bg_sidebar)
                .text_size(px(metrics.fs_meta))
                .text_color(colors.stroke_strong)
                .child(icon(name, 16.0, colors.stroke_strong))
                .child(label)
        };
        let _ = disabled;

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
            .child(
                entry(
                    "IconFolder",
                    "文件",
                    side_open && side_view == SideView::Files,
                )
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, window, cx| {
                        this.set_side_view(SideView::Files, window, cx)
                    }),
                ),
            )
            .child(
                entry(
                    "IconSearch",
                    "搜索",
                    side_open && side_view == SideView::Search,
                )
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, window, cx| {
                        this.set_side_view(SideView::Search, window, cx)
                    }),
                ),
            )
            .child(
                entry("IconTag", "标签", side_open && side_view == SideView::Tags).on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, window, cx| {
                        this.set_side_view(SideView::Tags, window, cx)
                    }),
                ),
            )
            .child(
                entry(
                    "IconBookmark",
                    "书签",
                    side_open && side_view == SideView::Bookmarks,
                )
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, window, cx| {
                        this.set_side_view(SideView::Bookmarks, window, cx)
                    }),
                ),
            )
            .child(entry("IconLinks", "反链", aside_open).on_mouse_down(
                MouseButton::Left,
                cx.listener(|this, _, _, cx| this.toggle_aside(cx)),
            ))
            .child(
                entry(
                    "IconTrash",
                    "回收站",
                    side_open && side_view == SideView::Trash,
                )
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, window, cx| {
                        this.set_side_view(SideView::Trash, window, cx)
                    }),
                ),
            )
            .child(entry("IconGraph", "图谱", graph_open).on_mouse_down(
                MouseButton::Left,
                cx.listener(|this, _, _, cx| this.open_graph(cx)),
            ))
            .child(div().flex_1())
            .child(entry("IconGear", "设置", false).on_mouse_down(
                MouseButton::Left,
                cx.listener(|this, _, _, cx| this.open_settings(cx)),
            ))
    }

    fn sidebar(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let width = self.sidebar_width;
        let has_vault = self.vault.is_some();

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
                    .child(self.side_title())
                    .child(
                        div()
                            .flex()
                            .flex_row()
                            .items_center()
                            .gap(px(metrics.sp_2))
                            .child(
                                div()
                                    .p(px(2.0))
                                    .rounded(px(metrics.r_sm))
                                    .hover(|style| style.bg(colors.bg_hover))
                                    .child(icon("IconFolderPlus", 13.0, colors.text_2))
                                    .on_mouse_down(
                                        MouseButton::Left,
                                        cx.listener(|this, _, window, cx| {
                                            this.open_new_note(window, cx)
                                        }),
                                    ),
                            )
                            .child(
                                div()
                                    .px(px(4.0))
                                    .h(px(18.0))
                                    .flex()
                                    .items_center()
                                    .rounded(px(metrics.r_sm))
                                    .text_color(colors.text_3)
                                    .when(has_vault, |el| {
                                        el.hover(|style| style.bg(colors.bg_hover)).on_mouse_down(
                                            MouseButton::Left,
                                            cx.listener(|this, _, _, cx| {
                                                this.reload_tree();
                                                cx.notify();
                                            }),
                                        )
                                    })
                                    .child(if has_vault { "F5 刷新" } else { "" }),
                            ),
                    ),
            )
            .child(div().flex_1().min_h(px(0.0)).child(self.side_body(cx)))
    }

    pub(crate) fn tree_row(&self, node: FileNode, cx: &mut Context<Self>) -> impl IntoElement {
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
        let chevron = if is_dir {
            Some(if collapsed {
                "IconChevron"
            } else {
                "IconChevronDown"
            })
        } else {
            None
        };
        let item_icon = if is_dir { "IconFolder" } else { "IconNote" };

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
            .child(match chevron {
                Some(name) => icon(name, 10.0, colors.text_3),
                None => div().w(px(10.0)).into_any_element(),
            })
            .child(icon(
                item_icon,
                14.0,
                if active { colors.accent } else { colors.text_3 },
            ))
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

    fn main_area(&self, cx: &mut Context<Self>, editor: &Entity<EditorState>) -> impl IntoElement {
        let colors = self.theme.colors;

        div()
            .flex_1()
            .h_full()
            .flex()
            .flex_col()
            .relative()
            .bg(colors.bg_canvas)
            .overflow_hidden()
            .child(self.tab_strip(cx))
            .children(self.external_banner(cx))
            .child(self.content(editor))
            .children(self.graph_view(cx))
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
                    .child(div().child(if tab.dirty {
                        format!("● {title}")
                    } else {
                        title.clone()
                    }))
                    .child(
                        div()
                            .child(icon("IconX", 11.0, colors.text_3))
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(move |this, _, _, cx| {
                                    this.close_tab(index, cx);
                                }),
                            ),
                    )
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| {
                            this.activate(index, cx);
                        }),
                    ),
            );
        }

        let mode_label = match self.active_tab().map(|tab| &tab.mode) {
            Some(ReadMode::Read) => "阅读",
            Some(ReadMode::Hybrid) => "混合",
            Some(ReadMode::Source) => "源码",
            None => "",
        };

        strip
            .child(div().flex_1())
            .child(
                div()
                    .px(px(metrics.sp_2))
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_2)
                    .child(mode_label)
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|this, _, _, cx| this.toggle_mode(cx)),
                    ),
            )
            .child(
                div()
                    .px(px(metrics.sp_2))
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_3)
                    .child(icon("IconPlus", 13.0, colors.text_3))
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|this, _, window, cx| {
                            cx.stop_propagation();
                            this.quick_open(window, cx);
                            cx.notify();
                        }),
                    ),
            )
    }

    fn external_banner(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        let notice = self.external_notice.clone()?;
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let has_path = self.external_path.is_some();

        Some(
            div()
                .flex()
                .flex_row()
                .items_center()
                .justify_between()
                .h(px(28.0))
                .px(px(metrics.sp_3))
                .bg(colors.bg_inset)
                .border_b(px(1.0))
                .border_color(colors.stroke)
                .text_size(px(metrics.fs_meta))
                .text_color(colors.text_body)
                .child(div().overflow_hidden().child(notice))
                .child(
                    div()
                        .flex()
                        .flex_row()
                        .items_center()
                        .gap(px(metrics.sp_2))
                        .child(if has_path {
                            div()
                                .px(px(metrics.sp_2))
                                .h(px(20.0))
                                .flex()
                                .items_center()
                                .rounded(px(metrics.r_sm))
                                .bg(colors.accent_soft)
                                .text_color(colors.text_1)
                                .child("重新加载")
                                .on_mouse_down(
                                    MouseButton::Left,
                                    cx.listener(|this, _, _, cx| this.reload_external(cx)),
                                )
                                .into_any_element()
                        } else {
                            div().into_any_element()
                        })
                        .child(
                            div()
                                .p(px(2.0))
                                .rounded(px(metrics.r_sm))
                                .hover(|style| style.bg(colors.bg_hover))
                                .child(icon("IconX", 12.0, colors.text_3))
                                .on_mouse_down(
                                    MouseButton::Left,
                                    cx.listener(|this, _, _, cx| this.dismiss_notice(cx)),
                                ),
                        ),
                )
                .into_any_element(),
        )
    }

    fn content(&self, editor: &Entity<EditorState>) -> impl IntoElement {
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
                // 混合：左源码右预览，两边同一份文本（预览随保存刷新）。
                if matches!(tab.mode, ReadMode::Hybrid) {
                    return div()
                        .flex_1()
                        .h_full()
                        .flex()
                        .flex_row()
                        .child(
                            div().flex_1().h_full().p(px(metrics.sp_4)).child(
                                Editor::new(editor)
                                    .bordered(false)
                                    .h(gpui_kit::DefiniteLength::Fraction(1.0)),
                            ),
                        )
                        .child(div().w(px(1.0)).h_full().bg(colors.stroke))
                        .child(
                            div()
                                .id("hybrid-preview")
                                .flex_1()
                                .h_full()
                                .overflow_y_scroll()
                                .px(px(metrics.sp_6))
                                .py(px(metrics.sp_6))
                                .child(self.render_blocks(&tab.text)),
                        )
                        .into_any_element();
                }
                // 源码模式不走阅读视图的滚动容器：编辑器自己管滚动与行高，
                // 套在 padding + overflow 里会让它的视口算错、正文被裁。
                if matches!(tab.mode, ReadMode::Source) {
                    return div()
                        .flex_1()
                        .h_full()
                        .p(px(metrics.sp_4))
                        .child(
                            Editor::new(editor)
                                .bordered(false)
                                .h(gpui_kit::DefiniteLength::Fraction(1.0)),
                        )
                        .into_any_element();
                }
                let reading = matches!(tab.mode, ReadMode::Read);
                let body = self.render_blocks(&tab.text);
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
                            .font_family(if reading { FONT_UI } else { FONT_SOURCE })
                            .text_size(px(metrics.fs_body))
                            .line_height(px(metrics.fs_body * metrics.lh_source))
                            .text_color(colors.text_body)
                            .child(body),
                    )
                    .into_any_element()
            }
        }
    }

    fn render_blocks(&self, text: &str) -> AnyElement {
        let mut column = div().flex().flex_col().gap(px(self.theme.metrics.sp_4));
        for block in parse_blocks(text) {
            column = column.child(self.render_block(block));
        }
        column.into_any_element()
    }

    fn render_block(&self, block: Block) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        match block {
            Block::Heading { level, text } => {
                let size = match level {
                    1 => metrics.fs_title,
                    2 => 22.0,
                    3 => 18.0,
                    _ => metrics.fs_ui_lg,
                };
                div()
                    .font_weight(gpui_kit::FontWeight::SEMIBOLD)
                    .text_size(px(size))
                    .line_height(px(size * 1.35))
                    .text_color(colors.text_1)
                    .child(text)
                    .into_any_element()
            }
            Block::Paragraph { text } => self.render_inline(&text),
            Block::ListItem {
                ordered,
                depth,
                text,
            } => {
                let marker = if ordered { "1." } else { "•" };
                div()
                    .flex()
                    .flex_row()
                    .items_start()
                    .gap(px(metrics.sp_2))
                    .pl(px(depth as f32 * metrics.sp_4))
                    .child(div().w(px(14.0)).text_color(colors.text_3).child(marker))
                    .child(self.render_inline(&text))
                    .into_any_element()
            }
            Block::Quote { text } => div()
                .flex()
                .flex_row()
                .gap(px(metrics.sp_3))
                .px(px(metrics.sp_3))
                .py(px(metrics.sp_2))
                .rounded(px(metrics.r_sm))
                .bg(colors.quote_wash)
                .child(div().w(px(3.0)).bg(colors.quote_rule))
                .child(
                    div()
                        .text_color(colors.quote_ink)
                        .child(self.render_inline(&text)),
                )
                .into_any_element(),
            Block::Code { lang, body } => {
                let mut block = div()
                    .flex()
                    .flex_col()
                    .gap(px(metrics.sp_1))
                    .p(px(metrics.sp_3))
                    .rounded(px(metrics.r_md))
                    .bg(colors.bg_inset)
                    .font_family(FONT_MONO)
                    .text_size(px(metrics.fs_code))
                    .line_height(px(metrics.fs_code * 1.6))
                    .text_color(colors.text_body);
                if !lang.is_empty() {
                    block = block.child(
                        div()
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child(lang),
                    );
                }
                block.child(body).into_any_element()
            }
            Block::Rule => div()
                .h(px(1.0))
                .bg(colors.stroke)
                .my(px(metrics.sp_2))
                .into_any_element(),
        }
    }

    fn render_inline(&self, text: &str) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let mut row = div().flex().flex_row().flex_wrap().items_baseline();

        for span in inline_spans(text) {
            let element = match span.style {
                InlineStyle::Plain => div().child(span.text),
                InlineStyle::Bold => div()
                    .font_weight(gpui_kit::FontWeight::SEMIBOLD)
                    .text_color(colors.text_1)
                    .child(span.text),
                InlineStyle::Italic => div().italic().child(span.text),
                InlineStyle::Code => div()
                    .px(px(4.0))
                    .rounded(px(3.0))
                    .bg(colors.bg_inset)
                    .font_family(FONT_MONO)
                    .text_size(px(metrics.fs_code))
                    .text_color(self.theme.markdown.code)
                    .child(span.text),
                InlineStyle::Link => div()
                    .text_color(self.theme.markdown.link)
                    .underline()
                    .child(span.text),
            };
            row = row.child(element);
        }

        row.into_any_element()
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
                                .child("快速切换"),
                        )
                        .child(match &self.palette_input {
                            Some(input) => {
                                div().w_full().child(Input::new(input)).into_any_element()
                            }
                            None => div().into_any_element(),
                        })
                        .child(list)
                        .on_mouse_down(MouseButton::Left, |_, _, cx| {
                            cx.stop_propagation();
                        }),
                ),
        )
    }
}

pub(crate) fn icon(name: &'static str, size: f32, color: gpui_kit::Rgba) -> AnyElement {
    gpui_kit::svg()
        .path(gpui_kit::SharedString::from(format!("icons/{name}.svg")))
        .size(px(size))
        .text_color(color)
        .into_any_element()
}

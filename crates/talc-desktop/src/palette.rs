//! 命令面板（Ctrl+K）与「切换库」浮层。
//!
//! 原版 `CommandPalette` 是全应用入口：按模式给命令，Ctrl+K 打开。这里先覆盖笔记模式
//! 的主干命令（快速打开、搜索、图谱、设置、主题、新建、日记、收藏、历史、附件、切库、
//! 回启动台 / 切模式）。博客与简单模式暂时用自己的快捷键，后续并入。

use gpui_kit::component::input::{Input, InputState};
use gpui_kit::{
    AnyElement, Context, Entity, MouseButton, Subscription, Window, div, prelude::*, px,
};

use crate::app::{App, Route};
use crate::shell::icon;

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Cmd {
    QuickOpen,
    Search,
    Settings,
    Theme,
    Graph,
    Snapshots,
    Attachments,
    NewNote,
    Daily,
    Bookmark,
    SwitchVault,
    Home,
    Mode(Route),
}

impl Cmd {
    fn label(self) -> &'static str {
        match self {
            Cmd::QuickOpen => "快速打开",
            Cmd::Search => "全文搜索",
            Cmd::Settings => "设置",
            Cmd::Theme => "切换主题",
            Cmd::Graph => "图谱",
            Cmd::Snapshots => "历史版本",
            Cmd::Attachments => "插入附件",
            Cmd::NewNote => "新建笔记",
            Cmd::Daily => "今天的日记",
            Cmd::Bookmark => "收藏 / 取消收藏当前笔记",
            Cmd::SwitchVault => "切换库…",
            Cmd::Home => "回到启动台",
            Cmd::Mode(Route::Blog) => "进入博客模式",
            Cmd::Mode(Route::Simple) => "进入简单模式",
            Cmd::Mode(Route::Notes) => "进入笔记模式",
            Cmd::Mode(Route::Home) => "启动台",
        }
    }

    fn icon(self) -> &'static str {
        match self {
            Cmd::QuickOpen => "IconSearch",
            Cmd::Search => "IconSearch",
            Cmd::Settings => "IconGear",
            Cmd::Theme => "IconMoon",
            Cmd::Graph => "IconGraph",
            Cmd::Snapshots => "IconCalendar",
            Cmd::Attachments => "IconLinks",
            Cmd::NewNote => "IconFolderPlus",
            Cmd::Daily => "IconCalendar",
            Cmd::Bookmark => "IconBookmark",
            Cmd::SwitchVault => "IconFolder",
            Cmd::Home => "IconHome",
            Cmd::Mode(_) => "IconGlobe",
        }
    }
}

impl App {
    pub fn open_palette(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.palette_open = true;
        self.palette_query.clear();
        if self.palette_input.is_none() {
            let input = cx.new(|cx| InputState::new(window, cx).placeholder("输入命令…"));
            let sub = cx.observe(&input, |this, input, cx| {
                this.palette_query = input.read(cx).value().to_string();
                cx.notify();
            });
            self.palette_input = Some(input);
            self.palette_sub = Some(sub);
        }
        if let Some(input) = &self.palette_input {
            input.update(cx, |state, cx| state.set_value("", window, cx));
        }
        cx.notify();
    }

    pub fn close_palette(&mut self, cx: &mut Context<Self>) {
        self.palette_open = false;
        cx.notify();
    }

    fn commands(&self) -> Vec<Cmd> {
        let mut list = vec![
            Cmd::QuickOpen,
            Cmd::Search,
            Cmd::Settings,
            Cmd::Theme,
            Cmd::Graph,
            Cmd::Snapshots,
            Cmd::Attachments,
            Cmd::NewNote,
            Cmd::Daily,
            Cmd::Bookmark,
            Cmd::SwitchVault,
        ];
        if self.route != Route::Home {
            list.push(Cmd::Home);
        }
        for route in [Route::Blog, Route::Notes, Route::Simple] {
            if route != self.route {
                list.push(Cmd::Mode(route));
            }
        }
        list
    }

    fn run(&mut self, cmd: Cmd, window: &mut Window, cx: &mut Context<Self>) {
        if cmd != Cmd::SwitchVault {
            self.palette_open = false;
        }
        match cmd {
            Cmd::QuickOpen => {
                self.route = Route::Notes;
                self.notes
                    .update(cx, |notes, cx| notes.quick_open(window, cx));
            }
            Cmd::Search => {
                self.route = Route::Notes;
                self.notes
                    .update(cx, |notes, cx| notes.open_search(window, cx));
            }
            Cmd::Settings => {
                self.notes.update(cx, |notes, cx| notes.open_settings(cx));
                self.route = Route::Notes;
            }
            Cmd::Theme => {
                self.notes.update(cx, |notes, cx| {
                    let next = match notes.theme.mode {
                        talc_app::settings::ResolvedTheme::Dark => {
                            talc_app::settings::ResolvedTheme::Light
                        }
                        talc_app::settings::ResolvedTheme::Light => {
                            talc_app::settings::ResolvedTheme::Sepia
                        }
                        talc_app::settings::ResolvedTheme::Sepia => {
                            talc_app::settings::ResolvedTheme::Dark
                        }
                    };
                    notes.set_theme_mode(next);
                    cx.notify();
                });
            }
            Cmd::Graph => {
                self.route = Route::Notes;
                self.notes.update(cx, |notes, cx| notes.open_graph(cx));
            }
            Cmd::Snapshots => {
                self.route = Route::Notes;
                self.notes.update(cx, |notes, cx| notes.open_snapshots(cx));
            }
            Cmd::Attachments => {
                self.route = Route::Notes;
                self.notes
                    .update(cx, |notes, cx| notes.open_attachments(cx));
            }
            Cmd::NewNote => {
                self.route = Route::Notes;
                self.notes
                    .update(cx, |notes, cx| notes.open_new_note(window, cx));
            }
            Cmd::Daily => {
                self.route = Route::Notes;
                self.notes.update(cx, |notes, cx| notes.open_daily(cx));
            }
            Cmd::Bookmark => {
                self.route = Route::Notes;
                self.notes.update(cx, |notes, cx| notes.toggle_bookmark(cx));
            }
            Cmd::SwitchVault => {
                self.open_vault_picker(window, cx);
            }
            Cmd::Home => self.enter(Route::Home, cx),
            Cmd::Mode(route) => self.enter(route, cx),
        }
        cx.notify();
    }

    pub fn open_vault_picker(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.vault_open = true;
        if self.vault_input.is_none() {
            let input = cx.new(|cx| InputState::new(window, cx).placeholder("库的绝对路径"));
            let sub = cx.observe(&input, |this, input, cx| {
                this.vault_query = input.read(cx).value().to_string();
                cx.notify();
            });
            self.vault_input = Some(input);
            self.vault_sub = Some(sub);
        }
        self.vault_query.clear();
        cx.notify();
    }

    fn close_vault_picker(&mut self, cx: &mut Context<Self>) {
        self.vault_open = false;
        cx.notify();
    }

    fn confirm_vault(&mut self, cx: &mut Context<Self>) {
        let path = std::path::PathBuf::from(self.vault_query.trim());
        if !path.is_dir() {
            return;
        }
        self.vault_open = false;
        self.route = Route::Notes;
        self.notes.update(cx, |notes, cx| {
            notes.set_vault(path);
            notes.reload_tree();
            cx.notify();
        });
        cx.notify();
    }

    pub fn palette_overlay(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        if !self.palette_open {
            return None;
        }
        let colors = self.notes.read(cx).theme.colors;
        let metrics = self.notes.read(cx).theme.metrics;
        let needle = self.palette_query.to_lowercase();

        let mut list = div()
            .id("palette-list")
            .flex_1()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .gap(px(1.0))
            .p(px(metrics.sp_2));

        for cmd in self.commands() {
            let label = cmd.label();
            if !needle.is_empty() && !label.to_lowercase().contains(&needle) {
                continue;
            }
            list = list.child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(8.0))
                    .px(px(metrics.sp_2))
                    .py(px(6.0))
                    .rounded(px(metrics.r_sm))
                    .text_size(px(metrics.fs_ui))
                    .text_color(colors.text_body)
                    .hover(move |style| style.bg(colors.bg_hover))
                    .child(icon(cmd.icon(), 14.0, colors.text_2))
                    .child(label)
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, window, cx| this.run(cmd, window, cx)),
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
                    cx.listener(|this, _, _, cx| this.close_palette(cx)),
                )
                .child(
                    div()
                        .w(px(560.0))
                        .max_h(px(420.0))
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
                                .p(px(metrics.sp_2))
                                .border_b(px(1.0))
                                .border_color(colors.stroke)
                                .child(icon("IconCommand", 12.0, colors.text_3))
                                .child(match &self.palette_input {
                                    Some(input) => div()
                                        .flex_1()
                                        .child(crate::widgets::field(input, colors, metrics, 0.0))
                                        .into_any_element(),
                                    None => div().flex_1().into_any_element(),
                                }),
                        )
                        .child(list),
                )
                .into_any_element(),
        )
    }

    pub fn vault_overlay(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        if !self.vault_open {
            return None;
        }
        let colors = self.notes.read(cx).theme.colors;
        let metrics = self.notes.read(cx).theme.metrics;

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
                    cx.listener(|this, _, _, cx| this.close_vault_picker(cx)),
                )
                .child(
                    div()
                        .w(px(560.0))
                        .flex()
                        .flex_col()
                        .gap(px(metrics.sp_2))
                        .p(px(metrics.sp_4))
                        .rounded(px(metrics.r_lg))
                        .bg(colors.bg_elevated)
                        .border_1()
                        .border_color(colors.stroke_strong)
                        .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                        .child(
                            div()
                                .text_size(px(metrics.fs_ui_lg))
                                .text_color(colors.text_1)
                                .child("切换库"),
                        )
                        .child(match &self.vault_input {
                            Some(input) => crate::widgets::field(input, colors, metrics, 0.0),
                            None => div().into_any_element(),
                        })
                        .child(
                            div()
                                .flex()
                                .flex_row()
                                .justify_end()
                                .gap(px(metrics.sp_2))
                                .child(
                                    div()
                                        .px(px(10.0))
                                        .h(px(26.0))
                                        .flex()
                                        .items_center()
                                        .rounded(px(metrics.r_sm))
                                        .bg(colors.bg_inset)
                                        .text_size(px(metrics.fs_meta))
                                        .text_color(colors.text_2)
                                        .child("取消")
                                        .on_mouse_down(
                                            MouseButton::Left,
                                            cx.listener(|this, _, _, cx| {
                                                this.close_vault_picker(cx)
                                            }),
                                        ),
                                )
                                .child(
                                    div()
                                        .px(px(10.0))
                                        .h(px(26.0))
                                        .flex()
                                        .items_center()
                                        .rounded(px(metrics.r_sm))
                                        .bg(colors.accent)
                                        .text_size(px(metrics.fs_meta))
                                        .text_color(colors.accent_ink)
                                        .child("打开")
                                        .on_mouse_down(
                                            MouseButton::Left,
                                            cx.listener(|this, _, _, cx| this.confirm_vault(cx)),
                                        ),
                                ),
                        ),
                )
                .into_any_element(),
        )
    }
}

#[allow(dead_code)]
fn unused(_: &Entity<InputState>, _: &Subscription, _: &mut Window, _: &mut App) {
    let _ = Input::new;
}

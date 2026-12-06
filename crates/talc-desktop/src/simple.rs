//! 简单模式：没有侧栏、没有预览，窗口里只有编辑区和右下角一行小字。
//!
//! 与原版 `SimpleWorkspace.tsx` + `SimpleFoot.tsx` 对应。打开文件用顶部的文件选择浮层
//! （原版走命令面板 / 系统对话框，这里先给一个库内文件列表）；`Ctrl+Shift+F` 进入沉浸，
//! `Esc` 退出。

use std::path::PathBuf;

use gpui_kit::component::input::{Editor, EditorState, Input, InputState};
use gpui_kit::{
    AnyElement, Context, Entity, FocusHandle, MouseButton, Render, Subscription, Window, div,
    prelude::*, px,
};
use talc_app::mode_session::ViewMode;
use talc_vault::{NodeKind, list_tree, read_text, write_text};

use crate::shell::icon;

pub struct SimpleTab {
    pub path: String,
    pub title: String,
    pub text: String,
    pub dirty: bool,
}

pub struct SimpleWorkspace {
    pub theme: crate::theme::Theme,
    pub root: Option<PathBuf>,
    pub articles: Vec<String>,
    pub tabs: Vec<SimpleTab>,
    pub active: usize,
    pub view: ViewMode,
    pub immersive: bool,
    pub picker_open: bool,
    pub picker_filter: String,
    filter_input: Option<Entity<InputState>>,
    filter_sub: Option<Subscription>,
    editor: Option<Entity<EditorState>>,
    editor_tab: Option<usize>,
    editor_sub: Option<Subscription>,
    focus: Option<FocusHandle>,
    pending_open: Option<String>,
}

impl SimpleWorkspace {
    pub fn new(theme: crate::theme::Theme) -> Self {
        let mut workspace = Self {
            theme,
            root: None,
            articles: Vec::new(),
            tabs: Vec::new(),
            active: 0,
            view: ViewMode::Wysiwyg,
            immersive: false,
            picker_open: false,
            picker_filter: String::new(),
            filter_input: None,
            filter_sub: None,
            editor: None,
            editor_tab: None,
            editor_sub: None,
            focus: None,
            pending_open: std::env::var("TALC_SIMPLE_OPEN").ok(),
        };
        if let Ok(root) = std::env::var("TALC_VAULT") {
            workspace.root = Some(PathBuf::from(root));
            workspace.reload_articles();
        }
        workspace
    }

    pub fn reload_articles(&mut self) {
        self.articles.clear();
        let Some(root) = &self.root else {
            return;
        };
        let Ok(nodes) = list_tree(root, 4) else {
            return;
        };
        for node in nodes {
            if matches!(node.kind, NodeKind::Dir) || !node.path.ends_with(".md") {
                continue;
            }
            if let Ok(relative) = std::path::Path::new(&node.path).strip_prefix(root) {
                self.articles
                    .push(relative.to_string_lossy().replace('\\', "/"));
            }
        }
        self.articles.sort();
    }

    pub fn set_view(&mut self, view: ViewMode, cx: &mut Context<Self>) {
        self.view = view;
        cx.notify();
    }

    pub fn toggle_immersive(&mut self, cx: &mut Context<Self>) {
        self.immersive = !self.immersive;
        cx.notify();
    }

    pub fn is_immersive(&self) -> bool {
        self.immersive
    }

    pub fn open_picker(&mut self, cx: &mut Context<Self>) {
        self.picker_open = true;
        self.picker_filter.clear();
        cx.notify();
    }

    pub fn close_picker(&mut self, cx: &mut Context<Self>) {
        self.picker_open = false;
        cx.notify();
    }

    pub fn set_filter(&mut self, value: String, cx: &mut Context<Self>) {
        self.picker_filter = value;
        cx.notify();
    }

    pub fn open_article(&mut self, relative: &str, window: &mut Window, cx: &mut Context<Self>) {
        self.save_editor(cx);
        if let Some(index) = self.tabs.iter().position(|tab| tab.path == relative) {
            self.active = index;
            cx.notify();
            return;
        }
        let Some(root) = &self.root else {
            return;
        };
        let Ok(text) = read_text(&root.join(relative)) else {
            return;
        };
        self.tabs.push(SimpleTab {
            path: relative.to_string(),
            title: relative.rsplit('/').next().unwrap_or(relative).to_string(),
            text,
            dirty: false,
        });
        self.active = self.tabs.len() - 1;
        self.editor = None;
        self.editor_tab = None;
        self.picker_open = false;
        self.ensure_editor(window, cx);
        cx.notify();
    }

    fn ensure_editor(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let active = self.active;
        if self.editor_tab == Some(active) && self.editor.is_some() {
            return;
        }
        let Some(tab) = self.tabs.get(active) else {
            self.editor = None;
            self.editor_tab = None;
            return;
        };
        let text = tab.text.clone();
        let editor = cx.new(|cx| EditorState::new(window, cx).default_value(text));
        self.editor_sub = Some(cx.observe(&editor, |this, editor, cx| {
            if let Some(tab) = this.tabs.get_mut(this.active) {
                let value = editor.read(cx).value().to_string();
                if tab.text != value {
                    tab.text = value;
                    tab.dirty = true;
                }
            }
            cx.notify();
        }));
        self.editor = Some(editor);
        self.editor_tab = Some(active);
    }

    pub fn save_editor(&mut self, cx: &mut Context<Self>) {
        let Some(editor) = &self.editor else {
            return;
        };
        let value = editor.read(cx).value().to_string();
        let Some(tab) = self.tabs.get_mut(self.active) else {
            return;
        };
        if !tab.dirty && tab.text == value {
            return;
        }
        tab.text = value;
        let Some(root) = &self.root else {
            return;
        };
        if write_text(&root.join(&tab.path), &tab.text).is_ok() {
            tab.dirty = false;
            cx.notify();
        }
    }

    pub fn switch_tab(&mut self, index: usize, window: &mut Window, cx: &mut Context<Self>) {
        self.save_editor(cx);
        if index < self.tabs.len() {
            self.active = index;
            self.editor = None;
            self.editor_tab = None;
            self.ensure_editor(window, cx);
            cx.notify();
        }
    }

    pub fn close_tab(&mut self, index: usize, window: &mut Window, cx: &mut Context<Self>) {
        self.save_editor(cx);
        if index >= self.tabs.len() {
            return;
        }
        self.tabs.remove(index);
        if self.active >= self.tabs.len() {
            self.active = self.tabs.len().saturating_sub(1);
        }
        self.editor = None;
        self.editor_tab = None;
        self.ensure_editor(window, cx);
        cx.notify();
    }

    pub fn word_count(&self) -> usize {
        let Some(tab) = self.tabs.get(self.active) else {
            return 0;
        };
        count_words(&tab.text)
    }

    pub fn dirty(&self) -> bool {
        self.tabs
            .get(self.active)
            .map(|tab| tab.dirty)
            .unwrap_or(false)
    }

    fn filtered_articles(&self) -> Vec<String> {
        let needle = self.picker_filter.trim().to_lowercase();
        self.articles
            .iter()
            .filter(|path| needle.is_empty() || path.to_lowercase().contains(&needle))
            .cloned()
            .collect()
    }

    fn focus(&mut self, cx: &mut Context<Self>) -> FocusHandle {
        if self.focus.is_none() {
            self.focus = Some(cx.focus_handle());
        }
        self.focus.clone().unwrap_or_else(|| cx.focus_handle())
    }

    fn handle_key(
        &mut self,
        event: &gpui_kit::KeyDownEvent,
        _window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let keystroke = &event.keystroke;
        let control = keystroke.modifiers.control;
        let shift = keystroke.modifiers.shift;

        if control && shift && keystroke.key == "f" {
            self.toggle_immersive(cx);
            cx.stop_propagation();
        } else if keystroke.key == "escape" && self.immersive {
            self.immersive = false;
            cx.notify();
            cx.stop_propagation();
        } else if control && keystroke.key == "s" {
            self.save_editor(cx);
            cx.stop_propagation();
        } else if control && keystroke.key == "p" {
            self.open_picker(cx);
            cx.stop_propagation();
        }
    }
}

impl Render for SimpleWorkspace {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        if let Some(relative) = self.pending_open.take() {
            self.open_article(&relative, window, cx);
        }
        self.ensure_editor(window, cx);
        if self.filter_input.is_none() {
            let input = cx.new(|cx| InputState::new(window, cx).placeholder("按文件名过滤"));
            let sub = cx.observe(&input, |this, input, cx| {
                let value = input.read(cx).value().to_string();
                this.set_filter(value, cx);
            });
            self.filter_input = Some(input);
            self.filter_sub = Some(sub);
        }

        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let focus = self.focus(cx);
        window.focus(&focus, cx);

        let mut body = div()
            .flex_1()
            .flex()
            .flex_col()
            .min_h(px(0.0))
            .bg(colors.bg_canvas)
            .track_focus(&focus)
            .on_key_down(
                cx.listener(|this, event: &gpui_kit::KeyDownEvent, window, cx| {
                    this.handle_key(event, window, cx)
                }),
            );

        if self.tabs.is_empty() {
            body = body.child(
                div()
                    .flex_1()
                    .flex()
                    .flex_col()
                    .items_center()
                    .justify_center()
                    .gap(px(8.0))
                    .child(
                        div()
                            .text_size(px(metrics.fs_ui))
                            .text_color(colors.text_2)
                            .child("没有打开的文件"),
                    )
                    .child(
                        div()
                            .px(px(10.0))
                            .h(px(26.0))
                            .flex()
                            .items_center()
                            .rounded(px(metrics.r_sm))
                            .bg(colors.bg_elevated)
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_1)
                            .child("打开文件")
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, _, cx| this.open_picker(cx)),
                            ),
                    )
                    .child(
                        div()
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child("Ctrl+P 打开文件 · Ctrl+Shift+F 沉浸写作"),
                    ),
            );
        } else {
            let mut strip = div()
                .h(px(34.0))
                .flex()
                .flex_row()
                .items_center()
                .gap(px(2.0))
                .px(px(8.0))
                .border_b(px(1.0))
                .border_color(colors.stroke)
                .bg(colors.bg_bar);

            for (index, tab) in self.tabs.iter().enumerate() {
                let active = index == self.active;
                strip = strip.child(
                    div()
                        .flex()
                        .flex_row()
                        .items_center()
                        .gap(px(6.0))
                        .h(px(27.0))
                        .px(px(8.0))
                        .rounded_t(px(metrics.r_sm))
                        .bg(if active {
                            colors.bg_canvas
                        } else {
                            colors.bg_bar
                        })
                        .text_size(px(metrics.fs_ui))
                        .text_color(if active { colors.text_1 } else { colors.text_3 })
                        .child(
                            div()
                                .max_w(px(220.0))
                                .overflow_hidden()
                                .child(tab.title.clone()),
                        )
                        .when(tab.dirty, |el| {
                            el.child(
                                div()
                                    .w(px(5.0))
                                    .h(px(5.0))
                                    .rounded(px(3.0))
                                    .bg(colors.modified),
                            )
                        })
                        .child(
                            div()
                                .p(px(1.0))
                                .rounded(px(metrics.r_sm))
                                .child(icon("IconX", 9.0, colors.text_3))
                                .on_mouse_down(
                                    MouseButton::Left,
                                    cx.listener(move |this, _, window, cx| {
                                        cx.stop_propagation();
                                        this.close_tab(index, window, cx);
                                    }),
                                ),
                        )
                        .on_mouse_down(
                            MouseButton::Left,
                            cx.listener(move |this, _, window, cx| {
                                this.switch_tab(index, window, cx)
                            }),
                        ),
                );
            }

            strip = strip.child(div().flex_1()).child(
                div()
                    .p(px(2.0))
                    .rounded(px(metrics.r_sm))
                    .hover(move |style| style.bg(colors.bg_hover))
                    .child(icon("IconPlus", 12.0, colors.text_3))
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|this, _, _, cx| this.open_picker(cx)),
                    ),
            );

            body = body.child(strip).child(
                div()
                    .flex_1()
                    .min_h(px(0.0))
                    .p(px(28.0))
                    .child(match &self.editor {
                        Some(editor) => div()
                            .w_full()
                            .h_full()
                            .child(
                                Editor::new(editor)
                                    .bordered(false)
                                    .h(gpui_kit::DefiniteLength::Fraction(1.0)),
                            )
                            .into_any_element(),
                        None => div().into_any_element(),
                    }),
            );
        }

        if !self.immersive && !self.tabs.is_empty() {
            body = body.child(
                div()
                    .absolute()
                    .right(px(18.0))
                    .bottom(px(12.0))
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(7.0))
                    .text_size(px(11.0))
                    .text_color(colors.text_3)
                    .opacity(0.55)
                    .child(format!("{} 字", self.word_count()))
                    .child(div().w(px(3.0)).h(px(3.0)).rounded_full().bg(colors.text_3))
                    .child(if self.dirty() {
                        "未保存"
                    } else {
                        "已保存"
                    }),
            );
        }

        div()
            .flex_1()
            .flex()
            .flex_col()
            .relative()
            .child(body)
            .when(self.picker_open, |el| el.child(self.picker_overlay(cx)))
            .into_any_element()
    }
}

impl SimpleWorkspace {
    fn picker_overlay(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let articles = self.filtered_articles();

        let mut list = div()
            .id("simple-picker-list")
            .flex_1()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .gap(px(1.0))
            .p(px(metrics.sp_2));

        if articles.is_empty() {
            list = list.child(
                div()
                    .p(px(metrics.sp_2))
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_3)
                    .child("没有匹配的文件"),
            );
        }
        for path in articles {
            let relative = path.clone();
            list = list.child(
                div()
                    .px(px(metrics.sp_2))
                    .py(px(5.0))
                    .rounded(px(metrics.r_sm))
                    .text_size(px(metrics.fs_ui))
                    .text_color(colors.text_body)
                    .hover(move |style| style.bg(colors.bg_hover))
                    .overflow_hidden()
                    .child(path)
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, window, cx| {
                            this.open_article(&relative, window, cx)
                        }),
                    ),
            );
        }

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
                cx.listener(|this, _, _, cx| this.close_picker(cx)),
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
                            .child(icon("IconSearch", 12.0, colors.text_3))
                            .child(match &self.filter_input {
                                Some(input) => {
                                    div().flex_1().child(Input::new(input)).into_any_element()
                                }
                                None => div().flex_1().into_any_element(),
                            }),
                    )
                    .child(list),
            )
            .into_any_element()
    }
}

fn count_words(text: &str) -> usize {
    let mut words = 0;
    let mut in_word = false;
    for ch in text.chars() {
        if ch.is_ascii_alphanumeric() || ch == '\'' || ch == '-' {
            if !in_word {
                words += 1;
                in_word = true;
            }
        } else if ch.is_whitespace() {
            in_word = false;
        } else if ch.is_alphanumeric() {
            words += 1;
            in_word = false;
        } else {
            in_word = false;
        }
    }
    words
}

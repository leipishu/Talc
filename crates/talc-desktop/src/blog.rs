//! 博客模式：268px 工具侧栏 + 单栏/双栏编辑区。
//!
//! 与原版 `BlogWorkspace.tsx` 对应：侧栏工具由注册表顺序排列（文章库 / 大纲 / 变更 /
//! 站点 / 发布检查），编辑区是主栏 + 可选副栏，源码视图下带预览与分隔条。
//! 视图切换由共享标题栏的分段控件驱动。

use std::path::{Path, PathBuf};

use gpui_kit::component::input::{Editor, EditorState, InputState};
use gpui_kit::{
    AnyElement, Context, Entity, FocusHandle, MouseButton, Render, Subscription, Window, div,
    prelude::*, px,
};
use talc_app::mode_session::{SplitPlacement, ViewMode};
use talc_vault::{NodeKind, list_tree, read_text, write_text};

use crate::markdown::{Block, parse_blocks};
use crate::shell::icon;
use crate::theme::{FONT_MONO, FONT_UI};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum BlogTool {
    Articles,
    Outline,
    Changes,
    Site,
    Preflight,
}

impl BlogTool {
    const ALL: [BlogTool; 5] = [
        BlogTool::Articles,
        BlogTool::Outline,
        BlogTool::Changes,
        BlogTool::Site,
        BlogTool::Preflight,
    ];

    fn label(self) -> &'static str {
        match self {
            BlogTool::Articles => "文章库",
            BlogTool::Outline => "大纲",
            BlogTool::Changes => "变更",
            BlogTool::Site => "站点",
            BlogTool::Preflight => "发布检查",
        }
    }
}

pub struct BlogTab {
    pub path: String,
    pub title: String,
    pub text: String,
    pub dirty: bool,
}

pub struct BlogWorkspace {
    pub theme: crate::theme::Theme,
    pub root: Option<PathBuf>,
    pub articles: Vec<String>,
    pub filter: String,
    pub tool: BlogTool,
    pub panel_open: bool,
    pub view: ViewMode,
    pub tabs: Vec<BlogTab>,
    pub active: usize,
    pub split: bool,
    pub split_side: SplitPlacement,
    pub preview_open: bool,
    pub preview_width: f32,
    pub outline: Vec<(usize, String)>,
    pub git_branch: Option<String>,
    pub git_changes: Vec<String>,
    pub site: Option<(String, String)>,
    pub error: Option<String>,
    filter_input: Option<Entity<InputState>>,
    filter_sub: Option<Subscription>,
    pending_open: Option<String>,
    editor: Option<Entity<EditorState>>,
    editor_tab: Option<usize>,
    editor_sub: Option<Subscription>,
    focus: Option<FocusHandle>,
}

impl BlogWorkspace {
    pub fn new(theme: crate::theme::Theme) -> Self {
        let mut workspace = Self {
            theme,
            root: None,
            articles: Vec::new(),
            filter: String::new(),
            tool: BlogTool::Articles,
            panel_open: true,
            view: match std::env::var("TALC_BLOG_VIEW").as_deref() {
                Ok("source") => ViewMode::Source,
                Ok("wysiwyg") => ViewMode::Wysiwyg,
                _ => ViewMode::Hybrid,
            },
            tabs: Vec::new(),
            active: 0,
            split: false,
            split_side: SplitPlacement::Right,
            preview_open: true,
            preview_width: 380.0,
            outline: Vec::new(),
            git_branch: None,
            git_changes: Vec::new(),
            site: None,
            error: None,
            filter_input: None,
            filter_sub: None,
            pending_open: std::env::var("TALC_BLOG_OPEN").ok(),
            editor: None,
            editor_tab: None,
            editor_sub: None,
            focus: None,
        };

        if let Ok(root) = std::env::var("TALC_VAULT") {
            workspace.load_root(PathBuf::from(root));
        }
        workspace
    }

    pub fn load_root(&mut self, root: PathBuf) {
        self.root = Some(root.clone());
        if let Some(profile) = talc_site::detect(&root) {
            self.site = Some((
                profile.name.to_string(),
                format!("{} · {} front matter", profile.marker, profile.front_matter),
            ));
        } else {
            self.site = None;
        }
        match talc_git::status(&root) {
            Ok(status) => {
                self.git_branch = Some(status.branch.clone());
                self.git_changes = status
                    .changes
                    .iter()
                    .map(|change| format!("{} {}", change.code, change.path))
                    .collect();
            }
            Err(_) => {
                self.git_branch = None;
                self.git_changes.clear();
            }
        }
        self.reload_articles();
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
            if matches!(node.kind, NodeKind::Dir) {
                continue;
            }
            if !node.path.ends_with(".md") {
                continue;
            }
            if let Ok(relative) = Path::new(&node.path).strip_prefix(root) {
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

    pub fn select_tool(&mut self, tool: BlogTool, cx: &mut Context<Self>) {
        self.tool = tool;
        self.panel_open = true;
        cx.notify();
    }

    pub fn toggle_panel(&mut self, cx: &mut Context<Self>) {
        self.panel_open = !self.panel_open;
        cx.notify();
    }

    pub fn toggle_split(&mut self, cx: &mut Context<Self>) {
        self.split = !self.split;
        cx.notify();
    }

    pub fn set_filter(&mut self, value: String, cx: &mut Context<Self>) {
        self.filter = value;
        cx.notify();
    }

    pub fn open_article(&mut self, relative: &str, window: &mut Window, cx: &mut Context<Self>) {
        self.save_editor(cx);
        if let Some(index) = self.tabs.iter().position(|tab| tab.path == relative) {
            self.active = index;
            self.refresh_outline();
            cx.notify();
            return;
        }
        let Some(root) = &self.root else {
            return;
        };
        let path = root.join(relative);
        let text = match read_text(&path) {
            Ok(text) => text,
            Err(error) => {
                self.error = Some(format!("{error:?}"));
                cx.notify();
                return;
            }
        };
        let title = relative.rsplit('/').next().unwrap_or(relative).to_string();
        self.tabs.push(BlogTab {
            path: relative.to_string(),
            title,
            text,
            dirty: false,
        });
        self.active = self.tabs.len() - 1;
        self.editor = None;
        self.editor_tab = None;
        self.ensure_editor(window, cx);
        self.refresh_outline();
        self.error = None;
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
            this.refresh_outline();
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
        let active = self.active;
        let Some(tab) = self.tabs.get_mut(active) else {
            return;
        };
        if !tab.dirty || tab.text == value && !tab.dirty {
            return;
        }
        tab.text = value;
        let Some(root) = &self.root else {
            return;
        };
        let path = root.join(&tab.path);
        match write_text(&path, &tab.text) {
            Ok(()) => {
                tab.dirty = false;
                self.error = None;
            }
            Err(error) => self.error = Some(format!("{error:?}")),
        }
        cx.notify();
    }

    pub fn switch_tab(&mut self, index: usize, window: &mut Window, cx: &mut Context<Self>) {
        self.save_editor(cx);
        if index < self.tabs.len() {
            self.active = index;
            self.editor = None;
            self.editor_tab = None;
            self.ensure_editor(window, cx);
            self.refresh_outline();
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
        self.refresh_outline();
        cx.notify();
    }

    fn refresh_outline(&mut self) {
        self.outline.clear();
        let Some(tab) = self.tabs.get(self.active) else {
            return;
        };
        for line in tab.text.lines() {
            let trimmed = line.trim_start();
            let level = trimmed.chars().take_while(|c| *c == '#').count();
            if level == 0 || level > 6 {
                continue;
            }
            let text = trimmed[level..].trim();
            if !text.is_empty() {
                self.outline.push((level, text.to_string()));
            }
        }
    }

    pub fn active_text(&self) -> String {
        self.tabs
            .get(self.active)
            .map(|tab| tab.text.clone())
            .unwrap_or_default()
    }

    fn filtered_articles(&self) -> Vec<&String> {
        let needle = self.filter.trim().to_lowercase();
        self.articles
            .iter()
            .filter(|path| needle.is_empty() || path.to_lowercase().contains(&needle))
            .collect()
    }

    pub fn focus(&mut self, cx: &mut Context<Self>) -> FocusHandle {
        if self.focus.is_none() {
            self.focus = Some(cx.focus_handle());
        }
        self.focus.clone().unwrap_or_else(|| cx.focus_handle())
    }

    pub fn handle_key(
        &mut self,
        event: &gpui_kit::KeyDownEvent,
        _window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let keystroke = &event.keystroke;
        if keystroke.modifiers.control && keystroke.key == "s" {
            self.save_editor(cx);
            cx.stop_propagation();
        }
    }
}

impl Render for BlogWorkspace {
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
        let focus = self.focus(cx);
        window.focus(&focus, cx);
        let colors = self.crate_theme(cx).colors;

        div()
            .flex_1()
            .flex()
            .flex_row()
            .bg(colors.bg_canvas)
            .font_family(FONT_UI)
            .text_color(colors.text_1)
            .track_focus(&focus)
            .on_key_down(
                cx.listener(|this, event: &gpui_kit::KeyDownEvent, window, cx| {
                    this.handle_key(event, window, cx)
                }),
            )
            .when(self.panel_open, |el| el.child(self.sidebar(cx)))
            .child(self.stage(cx))
            .into_any_element()
    }
}

impl BlogWorkspace {
    fn crate_theme(&self, _cx: &Context<Self>) -> crate::theme::Theme {
        self.theme
    }

    fn sidebar(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.crate_theme(cx).colors;
        let metrics = self.crate_theme(cx).metrics;

        let mut body = div()
            .id("blog-side-body")
            .flex_1()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .p(px(metrics.sp_2));

        match self.tool {
            BlogTool::Articles => {
                let articles = self
                    .filtered_articles()
                    .iter()
                    .map(|path| (*path).clone())
                    .collect::<Vec<_>>();
                if self.articles.is_empty() {
                    body = body.child(hint(
                        "不在这里找不到文章：检查 TALC_VAULT 是否指向仓库",
                        colors.text_3,
                        metrics.fs_meta,
                    ));
                }
                for path in articles {
                    let active = self
                        .tabs
                        .get(self.active)
                        .map(|tab| tab.path == path)
                        .unwrap_or(false);
                    let relative = path.clone();
                    body = body.child(
                        div()
                            .px(px(metrics.sp_2))
                            .py(px(4.0))
                            .rounded(px(metrics.r_sm))
                            .text_size(px(metrics.fs_ui))
                            .text_color(if active {
                                colors.text_1
                            } else {
                                colors.text_body
                            })
                            .bg(if active {
                                colors.bg_active
                            } else {
                                colors.bg_sidebar
                            })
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
            }
            BlogTool::Outline => {
                if self.outline.is_empty() {
                    body = body.child(hint(
                        "打开一篇文章后在这里显示标题大纲",
                        colors.text_3,
                        metrics.fs_meta,
                    ));
                }
                for (level, text) in &self.outline {
                    let indent = 4.0 + (level.saturating_sub(1) as f32) * 12.0;
                    body = body.child(
                        div()
                            .pl(px(indent))
                            .py(px(3.0))
                            .text_size(px(metrics.fs_ui))
                            .text_color(if *level == 1 {
                                colors.text_1
                            } else {
                                colors.text_body
                            })
                            .child(text.clone()),
                    );
                }
            }
            BlogTool::Changes => match &self.git_branch {
                Some(branch) => {
                    body = body.child(
                        div()
                            .flex()
                            .flex_row()
                            .items_center()
                            .gap(px(6.0))
                            .px(px(metrics.sp_2))
                            .py(px(4.0))
                            .child(icon("IconBranch", 12.0, colors.text_3))
                            .child(
                                div()
                                    .text_size(px(metrics.fs_ui))
                                    .text_color(colors.text_1)
                                    .child(branch.clone()),
                            ),
                    );
                    for change in &self.git_changes {
                        body = body.child(
                            div()
                                .px(px(metrics.sp_2))
                                .py(px(2.0))
                                .font_family(FONT_MONO)
                                .text_size(px(metrics.fs_meta))
                                .text_color(colors.text_3)
                                .child(change.clone()),
                        );
                    }
                    if self.git_changes.is_empty() {
                        body = body.child(hint("工作区没有变更", colors.text_3, metrics.fs_meta));
                    }
                }
                None => {
                    body = body.child(hint("这里不是 Git 仓库", colors.text_3, metrics.fs_meta));
                }
            },
            BlogTool::Site => match &self.site {
                Some((name, detail)) => {
                    body = body
                        .child(
                            div()
                                .px(px(metrics.sp_2))
                                .py(px(4.0))
                                .text_size(px(metrics.fs_ui))
                                .text_color(colors.text_1)
                                .child(name.clone()),
                        )
                        .child(hint(detail, colors.text_3, metrics.fs_meta));
                }
                None => {
                    body = body.child(hint(
                        "没有识别到站点（找不到 config/hugo/astro 等标记）",
                        colors.text_3,
                        metrics.fs_meta,
                    ));
                }
            },
            BlogTool::Preflight => {
                body = body.child(hint(
                    "发布检查还没接入：P4-2 只做站点识别，检查规则在后续补",
                    colors.text_3,
                    metrics.fs_meta,
                ));
                if let Some(error) = &self.error {
                    body = body.child(hint(error.clone(), colors.danger, metrics.fs_meta));
                }
            }
        }

        div()
            .w(px(268.0))
            .h_full()
            .flex()
            .flex_col()
            .bg(colors.bg_sidebar)
            .border_r(px(1.0))
            .border_color(colors.stroke)
            .child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(6.0))
                    .mx(px(8.0))
                    .my(px(6.0))
                    .child(icon("IconSearch", 12.0, colors.text_3))
                    .child(match &self.filter_input {
                        Some(input) => div()
                            .flex_1()
                            .child(crate::widgets::field(input, colors, metrics, 0.0))
                            .into_any_element(),
                        None => div().flex_1().into_any_element(),
                    }),
            )
            .child(
                div()
                    .flex()
                    .flex_row()
                    .gap(px(2.0))
                    .px(px(8.0))
                    .pb(px(4.0))
                    .children(BlogTool::ALL.map(|tool| {
                        let active = self.tool == tool;
                        div()
                            .px(px(8.0))
                            .h(px(24.0))
                            .flex()
                            .items_center()
                            .rounded(px(metrics.r_sm))
                            .bg(if active {
                                colors.bg_active
                            } else {
                                colors.bg_sidebar
                            })
                            .text_size(px(metrics.fs_meta))
                            .text_color(if active { colors.text_1 } else { colors.text_3 })
                            .hover(move |style| style.bg(colors.bg_hover))
                            .child(tool.label())
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(move |this, _, _, cx| this.select_tool(tool, cx)),
                            )
                    })),
            )
            .child(body)
            .child(
                div()
                    .h(px(30.0))
                    .flex()
                    .flex_row()
                    .items_center()
                    .justify_between()
                    .px(px(10.0))
                    .border_t(px(1.0))
                    .border_color(colors.stroke)
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_3)
                    .child(format!("{} 篇文章", self.articles.len()))
                    .child(
                        div()
                            .p(px(2.0))
                            .rounded(px(metrics.r_sm))
                            .hover(|style| style.bg(colors.bg_hover))
                            .child(icon("IconSidebarToggle", 14.0, colors.text_3))
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, _, cx| this.toggle_panel(cx)),
                            ),
                    ),
            )
            .into_any_element()
    }

    fn stage(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.crate_theme(cx).colors;
        let metrics = self.crate_theme(cx).metrics;

        if self.tabs.is_empty() {
            return div()
                .flex_1()
                .flex()
                .items_center()
                .justify_center()
                .flex_col()
                .gap(px(6.0))
                .bg(colors.bg_canvas)
                .child(
                    div()
                        .text_size(px(metrics.fs_ui))
                        .text_color(colors.text_2)
                        .child("没有打开的文章"),
                )
                .child(
                    div()
                        .text_size(px(metrics.fs_meta))
                        .text_color(colors.text_3)
                        .child("从左侧文章库选一篇开始写"),
                )
                .into_any_element();
        }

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
                            .max_w(px(180.0))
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
                        cx.listener(move |this, _, window, cx| this.switch_tab(index, window, cx)),
                    ),
            );
        }

        strip = strip
            .child(div().flex_1())
            .child(
                div()
                    .p(px(2.0))
                    .rounded(px(metrics.r_sm))
                    .hover(move |style| style.bg(colors.bg_hover))
                    .child(icon("IconPlus", 12.0, colors.text_3))
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|this, _, _, cx| this.select_tool(BlogTool::Articles, cx)),
                    ),
            )
            .child(
                div()
                    .p(px(2.0))
                    .rounded(px(metrics.r_sm))
                    .bg(if self.split {
                        colors.bg_active
                    } else {
                        colors.bg_bar
                    })
                    .hover(move |style| style.bg(colors.bg_hover))
                    .child(icon("IconSplitRight", 12.0, colors.text_3))
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|this, _, _, cx| this.toggle_split(cx)),
                    ),
            );

        let main_pane = div()
            .flex_1()
            .min_w(px(0.0))
            .p(px(24.0))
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
            });

        let show_preview = self.split || (self.preview_open && self.view == ViewMode::Source);
        let preview = show_preview.then(|| {
            div()
                .w(px(self.preview_width))
                .h_full()
                .p(px(20.0))
                .overflow_hidden()
                .text_size(px(metrics.fs_body))
                .text_color(colors.text_body)
                .child(self.render_preview(cx))
        });
        let divider = div().w(px(1.0)).h_full().bg(colors.stroke);

        let body = match preview {
            Some(preview) if self.split && self.split_side == SplitPlacement::Left => div()
                .flex()
                .flex_row()
                .flex_1()
                .min_h(px(0.0))
                .child(preview)
                .child(divider)
                .child(main_pane),
            Some(preview) => div()
                .flex()
                .flex_row()
                .flex_1()
                .min_h(px(0.0))
                .child(main_pane)
                .child(divider)
                .child(preview),
            None => div()
                .flex()
                .flex_row()
                .flex_1()
                .min_h(px(0.0))
                .child(main_pane),
        };

        div()
            .flex_1()
            .flex()
            .flex_col()
            .min_w(px(0.0))
            .bg(colors.bg_canvas)
            .child(strip)
            .child(body)
            .into_any_element()
    }

    fn render_preview(&self, cx: &Context<Self>) -> AnyElement {
        let colors = self.crate_theme(cx).colors;
        let metrics = self.crate_theme(cx).metrics;
        let text = self.active_text();
        let mut column = div().flex().flex_col().gap(px(8.0));
        if text.trim().is_empty() {
            column = column.child(hint("（空文档）", colors.text_3, metrics.fs_meta));
        }
        for block in parse_blocks(&text) {
            column = column.child(match block {
                Block::Heading { level, text } => {
                    let size = match level {
                        1 => 24.0,
                        2 => 19.0,
                        3 => 16.0,
                        _ => 14.0,
                    };
                    div()
                        .text_size(px(size))
                        .text_color(colors.text_1)
                        .child(text)
                }
                Block::Paragraph { text } => div()
                    .text_size(px(metrics.fs_body))
                    .text_color(colors.text_body)
                    .child(text),
                Block::ListItem {
                    ordered,
                    depth,
                    text,
                } => div()
                    .pl(px(8.0 + depth as f32 * 12.0))
                    .text_size(px(metrics.fs_body))
                    .text_color(colors.text_body)
                    .child(format!("{}{}", if ordered { "1. " } else { "• " }, text)),
                Block::Quote { text } => div()
                    .pl(px(10.0))
                    .border_l_2()
                    .border_color(colors.accent)
                    .text_color(colors.text_2)
                    .child(text),
                Block::Code { lang, body } => div()
                    .p(px(8.0))
                    .rounded(px(metrics.r_sm))
                    .bg(colors.bg_inset)
                    .font_family(FONT_MONO)
                    .text_size(px(metrics.fs_code))
                    .child(format!("{lang}\n{body}")),
                Block::Rule => div().h(px(1.0)).w_full().bg(colors.stroke),
            });
        }
        column.into_any_element()
    }
}

fn hint(text: impl Into<String>, color: gpui_kit::Rgba, size: f32) -> AnyElement {
    div()
        .p(px(6.0))
        .text_size(px(size))
        .text_color(color)
        .child(text.into())
        .into_any_element()
}

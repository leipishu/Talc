//! 应用路由：启动台 / 博客 / 笔记 / 简单。
//!
//! 原版四个路由对应三套外壳：home/blog/simple 共用 40px 标题栏，notes 自带完整外壳
//! （顶栏、活动条、左右侧栏、状态栏）。P4-1 先把路由、启动台与共享标题栏立起来，
//! 博客与简单的侧栏/编辑区在后续阶段接入。

use gpui_kit::{AnyElement, Context, Entity, Render, Subscription, Window, div, prelude::*, px};

use crate::blog::BlogWorkspace;
use crate::mode_shell::ModeShell;
use crate::workspace::Workspace;
use talc_app::mode_session::{ModeId, ViewMode};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Route {
    Home,
    Blog,
    Notes,
    Simple,
}

pub struct App {
    pub route: Route,
    pub notes: Entity<Workspace>,
    pub blog: Entity<BlogWorkspace>,
    pub simple: Entity<ModeShell>,
    pub menu_open: bool,
    _home: Subscription,
}

impl App {
    pub fn new(cx: &mut Context<Self>) -> Self {
        let notes = cx.new(|_| Workspace::new());
        let theme = notes.read(cx).theme;
        let blog = cx.new(move |_| BlogWorkspace::new(theme));
        let simple = cx.new(|_| ModeShell::new(ModeId::Simple));

        let home_notes = notes.clone();
        let blog_theme = blog.clone();
        let _home = cx.observe(&notes, move |this, _, cx| {
            let theme = home_notes.read(cx).theme;
            blog_theme.update(cx, |blog, _| blog.theme = theme);
            if home_notes.read(cx).home_requested {
                home_notes.update(cx, |workspace, cx| {
                    workspace.home_requested = false;
                    cx.notify();
                });
                this.enter(Route::Home, cx);
            }
        });

        let route = match std::env::var("TALC_ROUTE").as_deref() {
            Ok("blog") => Route::Blog,
            Ok("notes") => Route::Notes,
            Ok("simple") => Route::Simple,
            _ => Route::Home,
        };

        Self {
            route,
            notes,
            blog,
            simple,
            menu_open: false,
            _home,
        }
    }

    pub fn enter(&mut self, route: Route, cx: &mut Context<Self>) {
        self.route = route;
        self.menu_open = false;
        cx.notify();
    }

    pub fn mode_label(route: Route) -> &'static str {
        match route {
            Route::Home => "启动台",
            Route::Blog => "博客",
            Route::Notes => "笔记",
            Route::Simple => "简单",
        }
    }

    pub fn mode_blurb(route: Route) -> &'static str {
        match route {
            Route::Home => "",
            Route::Blog => "写文章、发布",
            Route::Notes => "长期积累、双向链接",
            Route::Simple => "开一个文件，写完就走",
        }
    }

    pub fn mode_icon(route: Route) -> &'static str {
        match route {
            Route::Home => "IconHome",
            Route::Blog => "IconGlobe",
            Route::Notes => "IconNote",
            Route::Simple => "IconPen",
        }
    }

    pub fn shell_view(&self, route: Route, cx: &Context<Self>) -> Option<ViewMode> {
        match route {
            Route::Blog => Some(self.blog.read(cx).view),
            Route::Simple => Some(self.simple.read(cx).view),
            _ => None,
        }
    }

    pub fn set_shell_view(&mut self, route: Route, view: ViewMode, cx: &mut Context<Self>) {
        match route {
            Route::Blog => self.blog.update(cx, |shell, cx| shell.set_view(view, cx)),
            Route::Simple => self.simple.update(cx, |shell, cx| shell.set_view(view, cx)),
            _ => {}
        }
        cx.notify();
    }

    fn current_body(&self, cx: &mut Context<Self>) -> AnyElement {
        match self.route {
            Route::Home => self.launcher_page(cx),
            Route::Blog => self.blog.clone().into_any_element(),
            Route::Simple => {
                let mode = self.simple.read(cx).mode;
                self.shell_body(mode, cx)
            }
            Route::Notes => self.notes.clone().into_any_element(),
        }
    }

    fn shell_body(&self, mode: ModeId, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.notes.read(cx).theme.colors;
        let metrics = self.notes.read(cx).theme.metrics;
        let (title, hint) = crate::mode_shell::body_hint(mode);
        let vault = std::env::var("TALC_VAULT").ok();

        div()
            .flex_1()
            .flex()
            .items_center()
            .justify_center()
            .bg(colors.bg_canvas)
            .child(
                div()
                    .w(px(560.0))
                    .flex()
                    .flex_col()
                    .gap(px(metrics.sp_3))
                    .child(
                        div()
                            .text_size(px(metrics.fs_ui_lg))
                            .text_color(colors.text_1)
                            .child(title),
                    )
                    .child(
                        div()
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child(hint),
                    )
                    .child(
                        div()
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child(match vault {
                                Some(path) => format!("当前库：{path}"),
                                None => "还没有打开库（设置 TALC_VAULT 后启动）".to_string(),
                            }),
                    ),
            )
            .into_any_element()
    }
}

impl Render for App {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = self.notes.read(cx).theme;
        crate::theme::sync_component_theme(&theme, cx);

        if self.route == Route::Notes {
            return self.notes.clone().into_any_element();
        }

        let colors = self.notes.read(cx).theme.colors;

        div()
            .size_full()
            .flex()
            .flex_col()
            .bg(colors.bg_win)
            .text_color(colors.text_1)
            .text_size(px(13.0))
            .font_family(crate::theme::FONT_UI)
            .child(self.titlebar(cx))
            .child(self.current_body(cx))
            .when(self.menu_open, |el| el.child(self.mode_menu_overlay(cx)))
            .into_any_element()
    }
}

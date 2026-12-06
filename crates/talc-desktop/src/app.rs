//! 应用路由：启动台 / 博客 / 笔记 / 简单。
//!
//! 原版四个路由对应三套外壳：home/blog/simple 共用 40px 标题栏，notes 自带完整外壳
//! （顶栏、活动条、左右侧栏、状态栏）。P4-1 先把路由、启动台与共享标题栏立起来，
//! 博客与简单的侧栏/编辑区在后续阶段接入。

use gpui_kit::{AnyElement, Context, Entity, Render, Subscription, Window, div, prelude::*, px};

use crate::blog::BlogWorkspace;
use crate::simple::SimpleWorkspace;
use crate::workspace::Workspace;
use talc_app::mode_session::ViewMode;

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
    pub simple: Entity<SimpleWorkspace>,
    pub menu_open: bool,
    pub palette_open: bool,
    pub palette_query: String,
    pub(crate) palette_input: Option<Entity<gpui_kit::component::input::InputState>>,
    pub(crate) palette_sub: Option<Subscription>,
    pub vault_open: bool,
    pub vault_query: String,
    pub(crate) vault_input: Option<Entity<gpui_kit::component::input::InputState>>,
    pub(crate) vault_sub: Option<Subscription>,

    _home: Subscription,
}

impl App {
    pub fn new(cx: &mut Context<Self>) -> Self {
        let notes = cx.new(|_| Workspace::new());
        let theme = notes.read(cx).theme;
        let blog = cx.new(move |_| BlogWorkspace::new(theme));
        let simple_theme = theme;
        let simple = cx.new(move |_| SimpleWorkspace::new(simple_theme));

        notes.update(cx, |notes, _| {
            notes.load_bookmarks();
            if std::env::var("TALC_PALETTE").is_ok() {
                notes.palette_request = true;
            }
        });
        let home_notes = notes.clone();
        let blog_theme = blog.clone();
        let simple_theme_sync = simple.clone();
        let _home = cx.observe(&notes, move |this, _, cx| {
            let theme = home_notes.read(cx).theme;
            blog_theme.update(cx, |blog, _| blog.theme = theme);
            simple_theme_sync.update(cx, |simple, _| simple.theme = theme);
            if home_notes.read(cx).menu_request {
                home_notes.update(cx, |workspace, cx| {
                    workspace.menu_request = false;
                    cx.notify();
                });
                this.menu_open = true;
                cx.notify();
            }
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
            palette_open: false,
            palette_query: String::new(),
            palette_input: None,
            palette_sub: None,
            vault_open: false,
            vault_query: String::new(),
            vault_input: None,
            vault_sub: None,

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
            Route::Simple => self.simple.clone().into_any_element(),
            Route::Notes => self.notes.clone().into_any_element(),
        }
    }
}

impl Render for App {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let theme = self.notes.read(cx).theme;
        crate::theme::sync_component_theme(&theme, cx);
        if self.notes.read(cx).palette_request {
            self.notes
                .update(cx, |notes, _| notes.palette_request = false);
            self.open_palette(window, cx);
        }

        if self.notes.read(cx).palette_request {
            self.notes
                .update(cx, |notes, _| notes.palette_request = false);
            self.open_palette(window, cx);
        }

        if self.route == Route::Notes {
            return div()
                .size_full()
                .child(self.notes.clone())
                .when(self.menu_open, |el| el.child(self.mode_menu_overlay(cx)))
                .children(self.palette_overlay(cx))
                .children(self.vault_overlay(cx))
                .into_any_element();
        }

        let colors = self.notes.read(cx).theme.colors;
        let immersive = self.route == Route::Simple && self.simple.read(cx).is_immersive();

        div()
            .size_full()
            .flex()
            .flex_col()
            .bg(colors.bg_win)
            .text_color(colors.text_1)
            .text_size(px(13.0))
            .font_family(crate::theme::FONT_UI)
            .when(!immersive, |el| el.child(self.titlebar(cx)))
            .child(self.current_body(cx))
            .when(self.menu_open, |el| el.child(self.mode_menu_overlay(cx)))
            .children(self.palette_overlay(cx))
            .children(self.vault_overlay(cx))
            .into_any_element()
    }
}

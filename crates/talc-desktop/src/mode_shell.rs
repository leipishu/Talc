//! 博客 / 简单模式的骨架：保存各自的视图状态，页面主体是占位说明。
//!
//! 侧栏、编辑区、预览分别由 P4-2（博客）与 P4-3（简单）接入。

use gpui_kit::{Context, Render, Window, div, prelude::*};
use talc_app::mode_session::{ModeId, ViewMode};

pub struct ModeShell {
    pub mode: ModeId,
    pub view: ViewMode,
}

impl ModeShell {
    pub fn new(mode: ModeId) -> Self {
        let view = match mode {
            ModeId::Simple => ViewMode::Wysiwyg,
            _ => ViewMode::Hybrid,
        };
        Self { mode, view }
    }

    pub fn set_view(&mut self, view: ViewMode, cx: &mut Context<Self>) {
        self.view = view;
        cx.notify();
    }
}

impl Render for ModeShell {
    fn render(&mut self, _window: &mut Window, _cx: &mut Context<Self>) -> impl IntoElement {
        div().size_full()
    }
}

pub fn view_label(view: ViewMode) -> &'static str {
    match view {
        ViewMode::Wysiwyg => "直观",
        ViewMode::Hybrid => "混合",
        ViewMode::Source => "源码",
    }
}

pub fn shell_views() -> [ViewMode; 3] {
    [ViewMode::Wysiwyg, ViewMode::Hybrid, ViewMode::Source]
}

pub fn body_hint(mode: ModeId) -> (&'static str, &'static str) {
    match mode {
        ModeId::Blog => (
            "博客模式",
            "P4-2 会在这里接入 268px 工具侧栏（文章库 / 大纲 / 变更 / 站点 / 发布检查）与可左右、上下分屏的双栏编辑区。",
        ),
        ModeId::Simple => (
            "简单模式",
            "P4-3 会在这里接入单栏编辑区与右下角的字数 / 存盘提示；没有侧栏，可进入沉浸写作。",
        ),
        ModeId::Notes => ("笔记模式", "笔记模式自带完整外壳。"),
    }
}

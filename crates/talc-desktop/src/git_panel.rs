//! Git 面板：分支信息、变更列表、最近提交。
//!
//! 原 WebView 版是 `ui/GitPanel.tsx` + `git/{BranchTab,ChangesTab,HistoryTab,DiffView}`。
//! 这一版先做到「看清仓库状态」：分支/领先落后、工作区变更、最近 40 条提交；
//! diff 视图与提交表单（stage/commit/push）留到 P3d-2 的下一步接 `talc_git` 写操作。

use gpui_kit::{AnyElement, Context, MouseButton, div, prelude::*, px};

use crate::shell::icon;
use crate::workspace::{GitTab, Workspace};

impl Workspace {
    pub fn git_panel(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        if !self.git_panel_open {
            return None;
        }
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        let mut body = div()
            .id("git-scroll")
            .flex()
            .flex_col()
            .flex_1()
            .overflow_y_scroll()
            .px(px(metrics.sp_2));

        match &self.git {
            None => {
                body = body.child(
                    div()
                        .p(px(metrics.sp_3))
                        .text_size(px(metrics.fs_meta))
                        .text_color(colors.text_3)
                        .child(
                            self.git_error
                                .clone()
                                .unwrap_or_else(|| "当前目录不是 Git 仓库".into()),
                        ),
                );
            }
            Some(git) => match self.git_tab {
                GitTab::Changes => {
                    if git.changes.is_empty() {
                        body = body.child(
                            div()
                                .p(px(metrics.sp_3))
                                .text_size(px(metrics.fs_meta))
                                .text_color(colors.text_3)
                                .child("工作区干净"),
                        );
                    }
                    for (code, path) in &git.changes {
                        body = body.child(self.git_row(code, path));
                    }
                }
                GitTab::History => {
                    for (short, date, subject) in &git.commits {
                        body = body.child(
                            div()
                                .flex()
                                .flex_col()
                                .gap(px(1.0))
                                .px(px(metrics.sp_2))
                                .py(px(6.0))
                                .rounded(px(metrics.r_sm))
                                .hover(|style| style.bg(colors.bg_hover))
                                .child(
                                    div()
                                        .text_size(px(metrics.fs_ui))
                                        .text_color(colors.text_body)
                                        .child(subject.clone()),
                                )
                                .child(
                                    div()
                                        .flex()
                                        .flex_row()
                                        .gap(px(metrics.sp_2))
                                        .text_size(px(metrics.fs_meta))
                                        .text_color(colors.text_3)
                                        .child(short.clone())
                                        .child(date.clone()),
                                ),
                        );
                    }
                }
            },
        }

        Some(
            div()
                .w(px(340.0))
                .h_full()
                .flex()
                .flex_col()
                .bg(colors.bg_sidebar)
                .border_l(px(1.0))
                .border_color(colors.stroke)
                .child(self.git_header(cx))
                .child(self.git_tabs(cx))
                .child(body)
                .into_any_element(),
        )
    }

    fn git_header(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let (branch, ahead, behind) = self
            .git
            .as_ref()
            .map(|git| (git.branch.clone(), git.ahead, git.behind))
            .unwrap_or_else(|| ("—".into(), 0, 0));

        div()
            .flex()
            .flex_row()
            .items_center()
            .justify_between()
            .h(px(metrics.h_bar))
            .px(px(metrics.sp_3))
            .border_b(px(1.0))
            .border_color(colors.stroke)
            .child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(metrics.sp_2))
                    .child(icon("IconBranch", 14.0, colors.text_2))
                    .child(
                        div()
                            .text_size(px(metrics.fs_ui))
                            .text_color(colors.text_1)
                            .child(branch),
                    )
                    .child(
                        div()
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child(if ahead + behind == 0 {
                                String::new()
                            } else {
                                format!("↑{ahead} ↓{behind}")
                            }),
                    ),
            )
            .child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(metrics.sp_1))
                    .child(
                        div()
                            .p(px(metrics.sp_1))
                            .rounded(px(metrics.r_sm))
                            .hover(|style| style.bg(colors.bg_hover))
                            .child(icon("IconRefresh", 13.0, colors.text_2))
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, _, cx| this.refresh_git(cx)),
                            ),
                    )
                    .child(
                        div()
                            .p(px(metrics.sp_1))
                            .rounded(px(metrics.r_sm))
                            .hover(|style| style.bg(colors.bg_hover))
                            .child(icon("IconX", 13.0, colors.text_2))
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, _, cx| this.close_git(cx)),
                            ),
                    ),
            )
            .into_any_element()
    }

    fn git_tabs(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let current = self.git_tab;

        let tab = |label: &'static str, value: GitTab, cx: &mut Context<Self>| {
            let active = current == value;
            div()
                .px(px(metrics.sp_2))
                .h(px(28.0))
                .flex()
                .items_center()
                .border_b(px(2.0))
                .border_color(if active { colors.accent } else { colors.stroke })
                .text_size(px(metrics.fs_meta))
                .text_color(if active { colors.text_1 } else { colors.text_3 })
                .child(label)
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _, _, cx| this.set_git_tab(value, cx)),
                )
        };

        div()
            .flex()
            .flex_row()
            .h(px(32.0))
            .px(px(metrics.sp_2))
            .gap(px(metrics.sp_1))
            .child(tab("变更", GitTab::Changes, cx))
            .child(tab("历史", GitTab::History, cx))
            .into_any_element()
    }

    fn git_row(&self, code: &str, path: &str) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        div()
            .flex()
            .flex_row()
            .items_center()
            .gap(px(metrics.sp_2))
            .h(px(24.0))
            .px(px(metrics.sp_1))
            .rounded(px(metrics.r_sm))
            .hover(|style| style.bg(colors.bg_hover))
            .child(
                div()
                    .w(px(18.0))
                    .font_family(crate::theme::FONT_MONO)
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.modified)
                    .child(code.trim().to_string()),
            )
            .child(
                div()
                    .overflow_hidden()
                    .text_size(px(metrics.fs_ui))
                    .text_color(colors.text_body)
                    .child(path.to_string()),
            )
            .into_any_element()
    }
}

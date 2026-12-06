//! 笔记模式的侧栏视图、右栏与状态栏。
//!
//! 对应原版 `SidePanel`（文件/回收站/搜索/标签/书签）与 `Aside`（反链/出链/大纲/属性）。

use gpui_kit::{AnyElement, Context, MouseButton, div, prelude::*, px};

use crate::theme::FONT_MONO;
use crate::workspace::{AsideTab, SideView, Workspace};

impl Workspace {
    pub fn side_body(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        match self.side_view {
            SideView::Files => {
                let mut list = div()
                    .id("tree-scroll")
                    .flex()
                    .flex_col()
                    .overflow_y_scroll();
                for node in self.visible_nodes() {
                    list = list.child(self.tree_row(node, cx));
                }
                list.into_any_element()
            }
            SideView::Search => {
                let mut column = div()
                    .id("search-side")
                    .flex()
                    .flex_col()
                    .gap(px(metrics.sp_1))
                    .p(px(metrics.sp_2));
                column = column.child(match &self.search_input {
                    Some(input) => crate::widgets::field(input, colors, metrics, 0.0),
                    None => div().into_any_element(),
                });
                column = column.child(match &self.replace_input {
                    Some(input) => crate::widgets::field(input, colors, metrics, 0.0),
                    None => div().into_any_element(),
                });
                column = column.child(
                    div()
                        .flex()
                        .flex_row()
                        .items_center()
                        .justify_between()
                        .text_size(px(metrics.fs_meta))
                        .text_color(colors.text_3)
                        .child(format!(
                            "{} 处命中 · 显示 {}",
                            self.search_total,
                            self.search_results.len()
                        ))
                        .child(
                            div()
                                .px(px(metrics.sp_2))
                                .h(px(20.0))
                                .flex()
                                .items_center()
                                .rounded(px(metrics.r_sm))
                                .bg(colors.bg_inset)
                                .text_color(colors.text_2)
                                .child("全部替换")
                                .on_mouse_down(
                                    MouseButton::Left,
                                    cx.listener(|this, _, _, cx| this.replace_all(cx)),
                                ),
                        ),
                );
                let mut results = div()
                    .id("search-side-results")
                    .flex_1()
                    .overflow_y_scroll()
                    .flex()
                    .flex_col()
                    .gap(px(1.0));
                if self.search_results.is_empty() {
                    results = results.child(
                        div()
                            .p(px(metrics.sp_2))
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child(
                                self.search_error
                                    .clone()
                                    .unwrap_or_else(|| "输入关键词搜索".into()),
                            ),
                    );
                }
                for (path, line, text) in &self.search_results {
                    let path = path.clone();
                    results = results.child(
                        div()
                            .flex()
                            .flex_col()
                            .gap(px(1.0))
                            .px(px(metrics.sp_2))
                            .py(px(4.0))
                            .rounded(px(metrics.r_sm))
                            .hover(move |style| style.bg(colors.bg_hover))
                            .child(
                                div()
                                    .text_size(px(metrics.fs_meta))
                                    .text_color(colors.text_3)
                                    .child(format!("{path}:{line}")),
                            )
                            .child(
                                div()
                                    .overflow_hidden()
                                    .text_size(px(metrics.fs_ui))
                                    .text_color(colors.text_body)
                                    .child(text.clone()),
                            )
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(move |this, _, _, cx| {
                                    this.open_search_hit(&path, cx);
                                }),
                            ),
                    );
                }
                column = column.child(results);
                column.into_any_element()
            }
            SideView::Tags => {
                let mut column = div()
                    .id("tags-side")
                    .flex()
                    .flex_col()
                    .gap(px(1.0))
                    .p(px(metrics.sp_2));
                if self.tags.is_empty() {
                    column = column.child(
                        div()
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child("库里还没有标签"),
                    );
                }
                for (name, count) in &self.tags {
                    column = column.child(
                        div()
                            .flex()
                            .flex_row()
                            .justify_between()
                            .px(px(metrics.sp_2))
                            .py(px(4.0))
                            .rounded(px(metrics.r_sm))
                            .hover(move |style| style.bg(colors.bg_hover))
                            .text_size(px(metrics.fs_ui))
                            .text_color(colors.text_body)
                            .child(format!("#{name}"))
                            .child(
                                div()
                                    .text_size(px(metrics.fs_meta))
                                    .text_color(colors.text_3)
                                    .child(count.to_string()),
                            ),
                    );
                }
                column.into_any_element()
            }
            SideView::Bookmarks => {
                let mut column = div()
                    .id("bookmarks-side")
                    .flex()
                    .flex_col()
                    .gap(px(1.0))
                    .p(px(metrics.sp_2));
                if self.bookmarks().is_empty() {
                    column = column.child(
                        div()
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child("还没有收藏：Ctrl+K → 收藏当前笔记"),
                    );
                }
                for path in self.bookmarks() {
                    let root = self.vault.clone();
                    let relative = path.clone();
                    column = column.child(
                        div()
                            .px(px(metrics.sp_2))
                            .py(px(4.0))
                            .rounded(px(metrics.r_sm))
                            .text_size(px(metrics.fs_ui))
                            .text_color(colors.text_body)
                            .hover(move |style| style.bg(colors.bg_hover))
                            .overflow_hidden()
                            .child(path.clone())
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(move |this, _, _, cx| {
                                    if let Some(root) = &root {
                                        this.open_path(&root.join(&relative), cx);
                                    }
                                }),
                            ),
                    );
                }
                column.into_any_element()
            }
            SideView::Trash => {
                let mut column = div()
                    .id("trash-side")
                    .flex()
                    .flex_col()
                    .gap(px(1.0))
                    .p(px(metrics.sp_2));
                if self.trash.is_empty() {
                    column = column.child(
                        div()
                            .text_size(px(metrics.fs_meta))
                            .text_color(colors.text_3)
                            .child("回收站是空的"),
                    );
                }
                for entry in &self.trash {
                    let original = entry.original.clone();
                    column = column.child(
                        div()
                            .flex()
                            .flex_col()
                            .gap(px(1.0))
                            .px(px(metrics.sp_2))
                            .py(px(4.0))
                            .rounded(px(metrics.r_sm))
                            .hover(move |style| style.bg(colors.bg_hover))
                            .child(
                                div()
                                    .text_size(px(metrics.fs_ui))
                                    .text_color(colors.text_body)
                                    .child(entry.name.clone()),
                            )
                            .child(
                                div()
                                    .font_family(FONT_MONO)
                                    .text_size(px(metrics.fs_meta))
                                    .text_color(colors.text_3)
                                    .child(entry.original.clone()),
                            )
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(move |this, _, _, cx| {
                                    this.restore_trash(&original, cx);
                                }),
                            ),
                    );
                }
                column.into_any_element()
            }
        }
    }

    pub fn aside(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let tabs = [
            (AsideTab::Backlinks, "反链"),
            (AsideTab::Outgoing, "出链"),
            (AsideTab::Outline, "大纲"),
            (AsideTab::Props, "属性"),
        ];

        let mut tabs_row = div().flex().flex_row().gap(px(2.0)).px(px(4.0)).h(px(28.0));
        for (tab, label) in tabs {
            let active = self.aside_tab == tab;
            tabs_row = tabs_row.child(
                div()
                    .flex_1()
                    .h_full()
                    .flex()
                    .items_center()
                    .justify_center()
                    .rounded(px(metrics.r_sm))
                    .bg(if active {
                        colors.bg_active
                    } else {
                        colors.bg_bar
                    })
                    .text_size(px(metrics.fs_meta))
                    .text_color(if active { colors.text_1 } else { colors.text_3 })
                    .child(label)
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| this.set_aside_tab(tab, cx)),
                    ),
            );
        }

        let mut body = div()
            .id("aside-body")
            .flex_1()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .gap(px(1.0))
            .p(px(metrics.sp_2));

        let empty = |text: &str| {
            div()
                .text_size(px(metrics.fs_meta))
                .text_color(colors.text_3)
                .child(text.to_string())
                .into_any_element()
        };

        body = body.child(match self.aside_tab {
            AsideTab::Backlinks => {
                if self.backlinks.is_empty() {
                    empty("没有反链")
                } else {
                    let mut list = div().flex().flex_col().gap(px(1.0));
                    for (path, text, line) in &self.backlinks {
                        list = list.child(
                            div()
                                .flex()
                                .flex_col()
                                .gap(px(1.0))
                                .px(px(metrics.sp_2))
                                .py(px(4.0))
                                .rounded(px(metrics.r_sm))
                                .hover(move |style| style.bg(colors.bg_hover))
                                .child(
                                    div()
                                        .text_size(px(metrics.fs_meta))
                                        .text_color(colors.text_3)
                                        .child(format!("{path}:{line}")),
                                )
                                .child(
                                    div()
                                        .overflow_hidden()
                                        .text_size(px(metrics.fs_ui))
                                        .text_color(colors.text_body)
                                        .child(text.clone()),
                                ),
                        );
                    }
                    list.into_any_element()
                }
            }
            AsideTab::Outgoing => {
                if self.outgoing.is_empty() {
                    empty("没有出链")
                } else {
                    let mut list = div().flex().flex_col().gap(px(1.0));
                    for (target, resolved, line) in &self.outgoing {
                        list = list.child(
                            div()
                                .flex()
                                .flex_row()
                                .gap(px(6.0))
                                .px(px(metrics.sp_2))
                                .py(px(4.0))
                                .text_size(px(metrics.fs_ui))
                                .text_color(if *resolved {
                                    colors.text_body
                                } else {
                                    colors.text_3
                                })
                                .child(format!("{target}  ·  第 {line} 行")),
                        );
                    }
                    list.into_any_element()
                }
            }
            AsideTab::Outline => {
                if self.outline.is_empty() {
                    empty("没有标题大纲")
                } else {
                    let mut list = div().flex().flex_col().gap(px(1.0));
                    for (level, text) in &self.outline {
                        let indent = 4.0 + (level.saturating_sub(1) as f32) * 10.0;
                        list = list.child(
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
                    list.into_any_element()
                }
            }
            AsideTab::Props => {
                let mut list = div().flex().flex_col().gap(px(2.0));
                if let Some(tab) = self.active_tab() {
                    list = list
                        .child(
                            div()
                                .font_family(FONT_MONO)
                                .text_size(px(metrics.fs_meta))
                                .text_color(colors.text_3)
                                .child(tab.path.to_string_lossy().to_string()),
                        )
                        .child(
                            div()
                                .text_size(px(metrics.fs_ui))
                                .text_color(colors.text_body)
                                .child(format!("{} 字", Workspace::word_count(&tab.text))),
                        );
                }
                list.into_any_element()
            }
        });

        div()
            .w(px(300.0))
            .h_full()
            .flex()
            .flex_col()
            .bg(colors.bg_sidebar)
            .border_l(px(1.0))
            .border_color(colors.stroke)
            .child(tabs_row)
            .child(body)
            .into_any_element()
    }

    pub fn restore_trash(&mut self, original: &str, cx: &mut Context<Self>) {
        let Some(root) = self.vault.clone() else {
            return;
        };
        let entry = self
            .trash
            .iter()
            .find(|entry| entry.original == original)
            .map(|entry| entry.path.clone());
        let Some(entry) = entry else {
            return;
        };
        if talc_vault::restore_trash(&root, std::path::Path::new(&entry)).is_ok() {
            self.reload_tree();
            self.refresh_trash();
        }
        cx.notify();
    }

    pub fn status_bar_view(&self) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let words = self
            .active_tab()
            .map(|tab| Workspace::word_count(&tab.text))
            .unwrap_or(0);
        let chars = self
            .active_tab()
            .map(|tab| tab.text.chars().count())
            .unwrap_or(0);
        let dirty = self.active_tab().map(|tab| tab.dirty).unwrap_or(false);
        let notes = self.notes_count();

        div()
            .h(px(24.0))
            .flex()
            .flex_row()
            .items_center()
            .gap(px(12.0))
            .px(px(10.0))
            .bg(colors.bg_bar)
            .border_t(px(1.0))
            .border_color(colors.stroke)
            .text_size(px(metrics.fs_meta))
            .text_color(colors.text_3)
            .child(format!("{notes} 篇笔记"))
            .when(self.active_tab().is_some(), |el| {
                el.child(format!("{words} 字"))
                    .child(format!("{chars} 字符"))
                    .child(
                        div()
                            .child(format!("{} 反链", self.backlinks.len()))
                            .on_mouse_down(MouseButton::Left, |_, _, _| {}),
                    )
            })
            .child(div().flex_1())
            .child(
                div()
                    .text_color(if dirty {
                        colors.modified
                    } else {
                        colors.text_3
                    })
                    .child(if dirty { "未保存" } else { "已保存" }),
            )
            .into_any_element()
    }

    fn notes_count(&self) -> usize {
        fn walk(nodes: &[talc_vault::Node], count: &mut usize) {
            for node in nodes {
                if matches!(node.kind, talc_vault::NodeKind::File) && node.path.ends_with(".md") {
                    *count += 1;
                }
            }
        }
        let mut count = 0;
        if let Some(root) = &self.vault
            && let Ok(nodes) = talc_vault::list_tree(root, 4)
        {
            walk(&nodes, &mut count);
        }
        count
    }

    pub fn side_title(&self) -> &'static str {
        match self.side_view {
            SideView::Files => "文件",
            SideView::Search => "搜索",
            SideView::Tags => "标签",
            SideView::Bookmarks => "书签",
            SideView::Trash => "回收站",
        }
    }
}

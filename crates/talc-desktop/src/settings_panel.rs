//! 设置中心：左侧 7 个分区，右侧对应表单。
//!
//! 原 WebView 版的 `ui/settings/SettingsDialog.tsx` + `sections/*`（外观、编辑器、笔记、
//! 博客、能力、高级、关于）。这里用 GPUI 重画，控件是手写的胶囊按钮与开关：
//! 组件库的表单控件在 P3a 还没和 `theme.rs` 完全对齐前，先保证行为与视觉一致。

use gpui_kit::{AnyElement, Context, MouseButton, Rgba, div, prelude::*, px};
use talc_app::prefs::Capability as Cap;
use talc_app::settings::{
    AccentName, AppearancePatch, DefaultView, Density, EditorPatch, Motion, SettingsPatch,
    SizeName, ThemeMode, WidthName,
};

use crate::shell::icon;
use crate::workspace::{SettingsTab, Workspace};

impl Workspace {
    pub fn settings_overlay(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        if !self.settings_open {
            return None;
        }
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        Some(
            div()
                .absolute()
                .inset_0()
                .bg(Rgba {
                    a: 0.45,
                    ..colors.bg_win
                })
                .flex()
                .items_center()
                .justify_center()
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, _, _, cx| this.close_settings(cx)),
                )
                .child(
                    div()
                        .w(px(760.0))
                        .h(px(560.0))
                        .flex()
                        .flex_col()
                        .rounded(px(metrics.r_lg))
                        .bg(colors.bg_elevated)
                        .border_1()
                        .border_color(colors.stroke_strong)
                        .overflow_hidden()
                        .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                        .child(self.settings_header(cx))
                        .child(
                            div()
                                .flex()
                                .flex_row()
                                .flex_1()
                                .min_h(px(0.0))
                                .child(self.settings_nav(cx))
                                .child(self.settings_body(cx)),
                        ),
                )
                .into_any_element(),
        )
    }

    fn settings_header(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        div()
            .flex()
            .flex_row()
            .items_center()
            .justify_between()
            .h(px(48.0))
            .px(px(metrics.sp_4))
            .border_b(px(1.0))
            .border_color(colors.stroke)
            .child(
                div()
                    .text_size(px(metrics.fs_ui_lg))
                    .text_color(colors.text_1)
                    .child("设置"),
            )
            .child(
                div()
                    .p(px(metrics.sp_1))
                    .rounded(px(metrics.r_sm))
                    .hover(|style| style.bg(colors.bg_hover))
                    .child(icon("IconX", 14.0, colors.text_2))
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|this, _, _, cx| this.close_settings(cx)),
                    ),
            )
            .into_any_element()
    }

    fn settings_nav(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let current = self.settings_tab;

        let mut nav = div()
            .w(px(176.0))
            .flex()
            .flex_col()
            .gap(px(2.0))
            .p(px(metrics.sp_2))
            .border_r(px(1.0))
            .border_color(colors.stroke)
            .bg(colors.bg_sidebar);

        for tab in SettingsTab::ALL {
            let active = tab == current;
            nav = nav.child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(metrics.sp_2))
                    .h(px(32.0))
                    .px(px(metrics.sp_2))
                    .rounded(px(metrics.r_sm))
                    .bg(if active {
                        colors.bg_active
                    } else {
                        colors.bg_sidebar
                    })
                    .text_size(px(metrics.fs_ui))
                    .text_color(if active { colors.text_1 } else { colors.text_2 })
                    .hover(|style| style.bg(colors.bg_hover))
                    .child(icon(
                        tab.icon(),
                        14.0,
                        if active { colors.accent } else { colors.text_3 },
                    ))
                    .child(tab.label())
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| this.set_settings_tab(tab, cx)),
                    ),
            );
        }
        nav.into_any_element()
    }

    fn settings_body(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;

        let content = match self.settings_tab {
            SettingsTab::Appearance => self.appearance_form(cx),
            SettingsTab::Editor => self.editor_form(cx),
            SettingsTab::Notes => self.notes_form(),
            SettingsTab::Blog => self.blog_form(cx),
            SettingsTab::Capabilities => self.capabilities_form(cx),
            SettingsTab::Advanced => self.advanced_form(cx),
            SettingsTab::About => self.about_form(),
        };

        div()
            .id("settings-scroll")
            .flex_1()
            .h_full()
            .overflow_y_scroll()
            .px(px(metrics.sp_6))
            .py(px(metrics.sp_4))
            .bg(colors.bg_elevated)
            .child(content)
            .into_any_element()
    }
}

fn row(
    colors: &crate::theme::Colors,
    metrics: &crate::theme::Metrics,
    label: &'static str,
    control: AnyElement,
) -> AnyElement {
    div()
        .flex()
        .flex_row()
        .items_center()
        .justify_between()
        .gap(px(metrics.sp_4))
        .py(px(metrics.sp_2))
        .child(
            div()
                .text_size(px(metrics.fs_ui))
                .text_color(colors.text_body)
                .child(label),
        )
        .child(div().flex().flex_row().gap(px(metrics.sp_1)).child(control))
        .into_any_element()
}

fn section(
    colors: &crate::theme::Colors,
    metrics: &crate::theme::Metrics,
    title: &'static str,
    body: AnyElement,
) -> AnyElement {
    div()
        .flex()
        .flex_col()
        .gap(px(metrics.sp_1))
        .mb(px(metrics.sp_4))
        .child(
            div()
                .text_size(px(metrics.fs_meta))
                .text_color(colors.text_3)
                .child(title),
        )
        .child(body)
        .into_any_element()
}

macro_rules! pill {
    ($self:ident, $label:expr, $active:expr, $cx:ident, $action:expr) => {{
        let colors = $self.theme.colors;
        let metrics = $self.theme.metrics;
        let active = $active;
        div()
            .px(px(metrics.sp_2))
            .h(px(24.0))
            .flex()
            .items_center()
            .rounded(px(metrics.r_sm))
            .bg(if active {
                colors.accent_soft
            } else {
                colors.bg_inset
            })
            .text_size(px(metrics.fs_meta))
            .text_color(if active { colors.text_1 } else { colors.text_2 })
            .child($label)
            .on_mouse_down(MouseButton::Left, $cx.listener($action))
            .into_any_element()
    }};
}

fn toggle(colors: &crate::theme::Colors, _metrics: &crate::theme::Metrics, on: bool) -> AnyElement {
    div()
        .w(px(34.0))
        .h(px(18.0))
        .p(px(2.0))
        .flex()
        .items_center()
        .rounded(px(9.0))
        .bg(if on { colors.accent } else { colors.bg_inset })
        .child(
            div()
                .w(px(14.0))
                .h(px(14.0))
                .rounded(px(7.0))
                .bg(colors.bg_elevated)
                .ml(if on { px(16.0) } else { px(0.0) }),
        )
        .into_any_element()
}

impl Workspace {
    fn appearance_form(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let appearance = self.settings.appearance.clone();

        let themes = [
            ("深色", ThemeMode::Dark),
            ("浅色", ThemeMode::Light),
            ("米色", ThemeMode::Sepia),
        ];
        let accents = [
            ("灰绿", AccentName::Talc),
            ("蓝", AccentName::Blue),
            ("琥珀", AccentName::Amber),
            ("紫", AccentName::Violet),
            ("玫红", AccentName::Rose),
        ];
        let sizes = [
            ("小", SizeName::S),
            ("中", SizeName::M),
            ("大", SizeName::L),
        ];
        let widths = [
            ("窄", WidthName::Narrow),
            ("标准", WidthName::Normal),
            ("宽", WidthName::Wide),
        ];

        let mut theme_row = div().flex().flex_row().gap(px(metrics.sp_1));
        for (label, mode) in themes {
            theme_row = theme_row.child(pill!(
                self,
                label,
                appearance.theme == mode,
                cx,
                move |this: &mut Workspace, _, _, cx| this.update_settings(
                    SettingsPatch {
                        appearance: Some(AppearancePatch {
                            theme: Some(mode),
                            ..Default::default()
                        }),
                        ..Default::default()
                    },
                    cx,
                )
            ));
        }

        let mut accent_row = div().flex().flex_row().gap(px(metrics.sp_1));
        for (label, accent) in accents {
            accent_row = accent_row.child(pill!(
                self,
                label,
                appearance.accent == accent,
                cx,
                move |this: &mut Workspace, _, _, cx| this.update_settings(
                    SettingsPatch {
                        appearance: Some(AppearancePatch {
                            accent: Some(accent),
                            ..Default::default()
                        }),
                        ..Default::default()
                    },
                    cx,
                )
            ));
        }

        let mut size_row = div().flex().flex_row().gap(px(metrics.sp_1));
        for (label, size) in sizes {
            size_row = size_row.child(pill!(
                self,
                label,
                appearance.size == size,
                cx,
                move |this: &mut Workspace, _, _, cx| this.update_settings(
                    SettingsPatch {
                        appearance: Some(AppearancePatch {
                            size: Some(size),
                            ..Default::default()
                        }),
                        ..Default::default()
                    },
                    cx,
                )
            ));
        }

        let mut width_row = div().flex().flex_row().gap(px(metrics.sp_1));
        for (label, width) in widths {
            width_row = width_row.child(pill!(
                self,
                label,
                appearance.width == width,
                cx,
                move |this: &mut Workspace, _, _, cx| this.update_settings(
                    SettingsPatch {
                        appearance: Some(AppearancePatch {
                            width: Some(width),
                            ..Default::default()
                        }),
                        ..Default::default()
                    },
                    cx,
                )
            ));
        }

        let mut density_row = div().flex().flex_row().gap(px(metrics.sp_1));
        for (label, density) in [("紧凑", Density::Compact), ("标准", Density::Standard)] {
            density_row = density_row.child(pill!(
                self,
                label,
                appearance.density == density,
                cx,
                move |this: &mut Workspace, _, _, cx| this.update_settings(
                    SettingsPatch {
                        appearance: Some(AppearancePatch {
                            density: Some(density),
                            ..Default::default()
                        }),
                        ..Default::default()
                    },
                    cx,
                )
            ));
        }

        let mut motion_row = div().flex().flex_row().gap(px(metrics.sp_1));
        for (label, motion) in [
            ("跟随系统", Motion::System),
            ("完整", Motion::Full),
            ("减弱", Motion::Reduced),
        ] {
            motion_row = motion_row.child(pill!(
                self,
                label,
                appearance.motion == motion,
                cx,
                move |this: &mut Workspace, _, _, cx| this.update_settings(
                    SettingsPatch {
                        appearance: Some(AppearancePatch {
                            motion: Some(motion),
                            ..Default::default()
                        }),
                        ..Default::default()
                    },
                    cx,
                )
            ));
        }

        let paper = appearance.paper;
        let paper_toggle = div()
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(move |this: &mut Workspace, _, _, cx| {
                    this.update_settings(
                        SettingsPatch {
                            appearance: Some(AppearancePatch {
                                paper: Some(!paper),
                                ..Default::default()
                            }),
                            ..Default::default()
                        },
                        cx,
                    )
                }),
            )
            .child(toggle(&colors, &metrics, paper))
            .into_any_element();

        div()
            .flex()
            .flex_col()
            .child(section(
                &colors,
                &metrics,
                "主题",
                row(&colors, &metrics, "外观", theme_row.into_any_element()),
            ))
            .child(row(
                &colors,
                &metrics,
                "强调色",
                accent_row.into_any_element(),
            ))
            .child(row(&colors, &metrics, "字号", size_row.into_any_element()))
            .child(row(&colors, &metrics, "栏宽", width_row.into_any_element()))
            .child(row(
                &colors,
                &metrics,
                "密度",
                density_row.into_any_element(),
            ))
            .child(row(
                &colors,
                &metrics,
                "动效",
                motion_row.into_any_element(),
            ))
            .child(row(&colors, &metrics, "纸张背景", paper_toggle))
            .into_any_element()
    }

    fn editor_form(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let editor = self.settings.editor.clone();

        let mut view_row = div().flex().flex_row().gap(px(metrics.sp_1));
        for (label, view) in [
            ("直观", DefaultView::Wysiwyg),
            ("混合", DefaultView::Hybrid),
            ("源码", DefaultView::Source),
        ] {
            view_row = view_row.child(pill!(
                self,
                label,
                editor.default_view == view,
                cx,
                move |this: &mut Workspace, _, _, cx| this.update_settings(
                    SettingsPatch {
                        editor: Some(EditorPatch {
                            default_view: Some(view),
                            ..Default::default()
                        }),
                        ..Default::default()
                    },
                    cx,
                )
            ));
        }

        let mut delay_row = div().flex().flex_row().gap(px(metrics.sp_1));
        for delay in [1000u64, 2000, 5000] {
            delay_row = delay_row.child(pill!(
                self,
                if delay == 1000 {
                    "1 秒"
                } else if delay == 2000 {
                    "2 秒"
                } else {
                    "5 秒"
                },
                editor.autosave_delay_ms == delay,
                cx,
                move |this: &mut Workspace, _, _, cx| this.update_settings(
                    SettingsPatch {
                        editor: Some(EditorPatch {
                            autosave_delay_ms: Some(delay),
                            ..Default::default()
                        }),
                        ..Default::default()
                    },
                    cx,
                )
            ));
        }

        let mut tab_row = div().flex().flex_row().gap(px(metrics.sp_1));
        for size in [2u8, 4] {
            tab_row = tab_row.child(pill!(
                self,
                if size == 2 { "2 空格" } else { "4 空格" },
                editor.tab_size == size,
                cx,
                move |this: &mut Workspace, _, _, cx| this.update_settings(
                    SettingsPatch {
                        editor: Some(EditorPatch {
                            tab_size: Some(size),
                            ..Default::default()
                        }),
                        ..Default::default()
                    },
                    cx,
                )
            ));
        }

        let toggle_row =
            |label: &'static str,
             value: bool,
             cx: &mut Context<Self>,
             update: fn(&mut Workspace, bool, &mut Context<Workspace>)| {
                row(
                    &colors,
                    &metrics,
                    label,
                    div()
                        .on_mouse_down(
                            MouseButton::Left,
                            cx.listener(move |this, _, _, cx| update(this, !value, cx)),
                        )
                        .child(toggle(&colors, &metrics, value))
                        .into_any_element(),
                )
            };

        let line_numbers = editor.line_numbers;
        let spellcheck = editor.spellcheck;
        let close_brackets = editor.close_brackets;
        let preview_open = editor.preview_open;
        let blog_autosave = editor.blog_autosave;

        div()
            .flex()
            .flex_col()
            .child(section(
                &colors,
                &metrics,
                "默认视图",
                row(
                    &colors,
                    &metrics,
                    "打开新笔记时",
                    view_row.into_any_element(),
                ),
            ))
            .child(row(
                &colors,
                &metrics,
                "自动保存延迟",
                delay_row.into_any_element(),
            ))
            .child(row(
                &colors,
                &metrics,
                "缩进宽度",
                tab_row.into_any_element(),
            ))
            .child(toggle_row(
                "显示行号",
                line_numbers,
                cx,
                |this, value, cx| {
                    this.update_settings(
                        SettingsPatch {
                            editor: Some(EditorPatch {
                                line_numbers: Some(value),
                                ..Default::default()
                            }),
                            ..Default::default()
                        },
                        cx,
                    )
                },
            ))
            .child(toggle_row(
                "拼写检查",
                spellcheck,
                cx,
                |this, value, cx| {
                    this.update_settings(
                        SettingsPatch {
                            editor: Some(EditorPatch {
                                spellcheck: Some(value),
                                ..Default::default()
                            }),
                            ..Default::default()
                        },
                        cx,
                    )
                },
            ))
            .child(toggle_row(
                "自动闭合括号",
                close_brackets,
                cx,
                |this, value, cx| {
                    this.update_settings(
                        SettingsPatch {
                            editor: Some(EditorPatch {
                                close_brackets: Some(value),
                                ..Default::default()
                            }),
                            ..Default::default()
                        },
                        cx,
                    )
                },
            ))
            .child(toggle_row(
                "默认展开预览",
                preview_open,
                cx,
                |this, value, cx| {
                    this.update_settings(
                        SettingsPatch {
                            editor: Some(EditorPatch {
                                preview_open: Some(value),
                                ..Default::default()
                            }),
                            ..Default::default()
                        },
                        cx,
                    )
                },
            ))
            .child(toggle_row(
                "博客自动保存",
                blog_autosave,
                cx,
                |this, value, cx| {
                    this.update_settings(
                        SettingsPatch {
                            editor: Some(EditorPatch {
                                blog_autosave: Some(value),
                                ..Default::default()
                            }),
                            ..Default::default()
                        },
                        cx,
                    )
                },
            ))
            .into_any_element()
    }

    fn notes_form(&self) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        div()
            .flex()
            .flex_col()
            .gap(px(metrics.sp_2))
            .child(
                div()
                    .text_size(px(metrics.fs_ui))
                    .text_color(colors.text_body)
                    .child(format!(
                        "当前库：{}",
                        self.vault
                            .as_ref()
                            .map(|root| root.to_string_lossy().to_string())
                            .unwrap_or_else(|| "未打开".into())
                    )),
            )
            .child(
                div()
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_3)
                    .child("左右栏宽度与分屏比例由拖拽决定，会话持久化在 P3d-2 接回。"),
            )
            .into_any_element()
    }

    fn blog_form(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let draft = self.blog.draft;
        let article_dir = self.blog.article_dir.clone();

        let control = row(
            &colors,
            &metrics,
            "新文章默认 draft",
            div()
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _, _, cx| this.set_blog_draft(!draft, cx)),
                )
                .child(toggle(&colors, &metrics, draft))
                .into_any_element(),
        );

        div()
            .flex()
            .flex_col()
            .child(control)
            .child(
                div()
                    .mt(px(metrics.sp_3))
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_3)
                    .child(if article_dir.is_empty() {
                        "文章目录：自动探测 content root".to_string()
                    } else {
                        format!("文章目录：{article_dir}")
                    }),
            )
            .into_any_element()
    }

    fn capabilities_form(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let items = [
            ("图谱", Cap::Graph, self.capabilities.graph),
            ("模板", Cap::Templates, self.capabilities.templates),
            ("书签", Cap::Bookmarks, self.capabilities.bookmarks),
            ("日记", Cap::Daily, self.capabilities.daily),
        ];

        let mut form = div().flex().flex_col();
        for (label, capability, value) in items {
            form = form.child(row(
                &colors,
                &metrics,
                label,
                div()
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, _, cx| {
                            this.toggle_capability(capability, !value, cx)
                        }),
                    )
                    .child(toggle(&colors, &metrics, value))
                    .into_any_element(),
            ));
        }
        form.into_any_element()
    }

    fn advanced_form(&self, cx: &mut Context<Self>) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        let profiling = self.settings.advanced.profiling;

        row(
            &colors,
            &metrics,
            "性能埋点",
            div()
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _, _, cx| {
                        this.update_settings(
                            SettingsPatch {
                                advanced: Some(talc_app::settings::AdvancedPatch {
                                    profiling: Some(!profiling),
                                }),
                                ..Default::default()
                            },
                            cx,
                        )
                    }),
                )
                .child(toggle(&colors, &metrics, profiling))
                .into_any_element(),
        )
        .into_any_element()
    }

    fn about_form(&self) -> AnyElement {
        let colors = self.theme.colors;
        let metrics = self.theme.metrics;
        div()
            .flex()
            .flex_col()
            .gap(px(metrics.sp_2))
            .child(
                div()
                    .text_size(px(metrics.fs_title))
                    .text_color(colors.text_1)
                    .child("Talc"),
            )
            .child(
                div()
                    .text_size(px(metrics.fs_ui))
                    .text_color(colors.text_2)
                    .child("本地优先的 Markdown 写作工具 · GPUI 重写版"),
            )
            .child(
                div()
                    .text_size(px(metrics.fs_meta))
                    .text_color(colors.text_3)
                    .child("状态文件：%APPDATA%\\Talc\\ui-state.json"),
            )
            .into_any_element()
    }
}

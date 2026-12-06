//! 设计令牌：从 `src/styles/tokens.css` 提取到 Rust。
//!
//! 三条硬规则：
//! 1. 组件里不写颜色字面量，一律取 `Theme` 字段；`tokens.css` 里有的语义这里都要有。
//! 2. 尺寸同理：间距、圆角、栏高、字号、栏宽都走 [`Metrics`]。
//! 3. CSS 里能用 `color-mix` 算的（强调色软底、选区、引用块）在这里用 [`mix`] / `with_alpha` 算，
//!    不要在调用点手调透明度——否则换主题时同一处会出现两种深浅。
//!
//! 目前覆盖外壳与内容排版所需的语义色、Markdown/代码着色、diff 色与阴影。
//! `color-mix`、`backdrop-filter` 这类 GPUI 无法等价表达的效果，差异记在 `docs/visual-diff.md`。

use gpui_kit::{Rgba, rgb, rgba};
use talc_app::settings::{AccentName, ResolvedTheme, SizeName, WidthName};

/// UI 字体栈：与 `--font-ui` 一致（Windows 上会落到 Segoe UI Variable / 雅黑）。
pub const FONT_UI: &str =
    "Segoe UI Variable Text, Segoe UI, PingFang SC, Microsoft YaHei, system-ui, sans-serif";
/// 等宽字体栈：源码视图与代码块。
pub const FONT_MONO: &str =
    "Cascadia Mono, JetBrains Mono, Consolas, Sarasa Mono SC, Microsoft YaHei, monospace";
/// 源码模式优先中文等宽：雅黑在中文正文里比默认衬线好读。
pub const FONT_SOURCE: &str = "Sarasa Mono SC, Noto Sans Mono CJK SC, Cascadia Mono, JetBrains Mono, Consolas, Microsoft YaHei, monospace";

/// 颜色令牌。字段名对应 `tokens.css` 的 CSS 变量（下划线替掉连字符）。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Colors {
    pub bg_win: Rgba,
    pub bg_bar: Rgba,
    pub bg_sidebar: Rgba,
    pub bg_canvas: Rgba,
    pub bg_elevated: Rgba,
    pub bg_hover: Rgba,
    pub bg_active: Rgba,
    pub bg_inset: Rgba,
    pub bg_raise: Rgba,

    pub text_1: Rgba,
    pub text_body: Rgba,
    pub text_2: Rgba,
    pub text_3: Rgba,

    pub stroke: Rgba,
    pub stroke_strong: Rgba,

    pub accent: Rgba,
    pub accent_hover: Rgba,
    pub accent_soft: Rgba,
    pub accent_ink: Rgba,

    pub danger: Rgba,
    pub modified: Rgba,
    pub selection: Rgba,
    pub selection_focused: Rgba,

    pub titlebar_bg: Rgba,

    pub quote_rule: Rgba,
    pub quote_wash: Rgba,
    pub quote_ink: Rgba,
    pub quote_glyph: Rgba,
}

/// 源码模式的 Markdown 包裹符号着色：靠色相区分，不靠深浅。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MarkdownTokens {
    pub hash: Rgba,
    pub quote: Rgba,
    pub list: Rgba,
    pub emphasis: Rgba,
    pub code: Rgba,
    pub link: Rgba,
    pub url: Rgba,
    pub info: Rgba,
    pub escape: Rgba,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct CodeTokens {
    pub keyword: Rgba,
    pub string: Rgba,
    pub number: Rgba,
    pub comment: Rgba,
    pub function: Rgba,
    pub attribute: Rgba,
    pub ty: Rgba,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DiffTokens {
    pub add: Rgba,
    pub del: Rgba,
    pub hunk: Rgba,
    pub add_bg: Rgba,
    pub del_bg: Rgba,
    pub add_mark: Rgba,
    pub del_mark: Rgba,
}

/// 单层阴影。CSS 的 `box-shadow` 是列表，这里按层展开，渲染时逐层画。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Shadow {
    pub color: Rgba,
    pub offset_x: f32,
    pub offset_y: f32,
    pub blur: f32,
    pub spread: f32,
}

/// `--shadow-1` / `--shadow-2` 是两层，`--shadow-ctl` 是一层 0.5px 描边。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Shadows {
    pub level_1: [Shadow; 2],
    pub level_2: [Shadow; 2],
    pub control: Shadow,
}

/// 间距、圆角、外壳尺寸与字号。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Metrics {
    pub sp_1: f32,
    pub sp_2: f32,
    pub sp_3: f32,
    pub sp_4: f32,
    pub sp_6: f32,
    pub sp_8: f32,

    pub r_sm: f32,
    pub r_md: f32,
    pub r_lg: f32,
    pub r_xl: f32,

    pub h_bar: f32,
    pub h_ctl: f32,
    pub w_side: f32,
    /// 正文栏宽，随"栏宽"设置三档变化。
    pub measure: f32,

    pub fs_meta: f32,
    pub fs_ui: f32,
    pub fs_ui_lg: f32,
    pub fs_body: f32,
    pub fs_code: f32,
    pub fs_source: f32,
    pub fs_title: f32,
    pub lh_source: f32,
}

/// 动效时长与缓动曲线（CSS 的 `cubic-bezier` 四点）。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MotionTokens {
    pub fast_ms: u64,
    pub mid_ms: u64,
    pub slow_ms: u64,
    pub slide_ms: u64,
    pub ease: [f32; 4],
    pub ease_out: [f32; 4],
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Theme {
    pub mode: ResolvedTheme,
    pub accent_name: AccentName,
    pub size: SizeName,
    pub width: WidthName,
    pub colors: Colors,
    pub markdown: MarkdownTokens,
    pub code: CodeTokens,
    pub diff: DiffTokens,
    pub shadows: Shadows,
    pub metrics: Metrics,
    pub motion: MotionTokens,
}

fn with_alpha(color: Rgba, alpha: f32) -> Rgba {
    Rgba {
        r: color.r,
        g: color.g,
        b: color.b,
        a: alpha,
    }
}

/// `color-mix(in srgb, a (1-t), b t)`：按 sRGB 分量线性插值，alpha 同步插值。
pub fn mix(a: Rgba, b: Rgba, t: f32) -> Rgba {
    let t = t.clamp(0.0, 1.0);
    Rgba {
        r: a.r * (1.0 - t) + b.r * t,
        g: a.g * (1.0 - t) + b.g * t,
        b: a.b * (1.0 - t) + b.b * t,
        a: a.a * (1.0 - t) + b.a * t,
    }
}

/// 强调色三件套：`(accent, accent_hover, accent_soft 透明度)`。
fn accent_palette(mode: ResolvedTheme, accent: AccentName) -> (Rgba, Rgba, f32) {
    match (mode, accent) {
        // 默认的"滑石灰绿"，三套主题各有一档
        (ResolvedTheme::Dark, AccentName::Talc | AccentName::Green) => {
            (rgb(0x93b29a), rgb(0xa6c3ac), 0.22)
        }
        (ResolvedTheme::Light, AccentName::Talc | AccentName::Green) => {
            (rgb(0x5e7a66), rgb(0x4e6755), 0.13)
        }
        (ResolvedTheme::Sepia, AccentName::Talc | AccentName::Green) => {
            (rgb(0x5c7355), rgb(0x4c6246), 0.14)
        }
        // 深色底上提亮一档，保证可读
        (ResolvedTheme::Dark, AccentName::Blue) => (rgb(0x6ea8f0), rgb(0x85b8f5), 0.16),
        (ResolvedTheme::Dark, AccentName::Amber) => (rgb(0xd9a15a), rgb(0xe5b273), 0.16),
        (ResolvedTheme::Dark, AccentName::Violet) => (rgb(0xb39ce8), rgb(0xc3b0ee), 0.18),
        (ResolvedTheme::Dark, AccentName::Rose) => (rgb(0xe58aa0), rgb(0xeb9db0), 0.16),
        // 浅色与米色共用一套强调色
        (_, AccentName::Blue) => (rgb(0x0071e3), rgb(0x0077ed), 0.16),
        (_, AccentName::Amber) => (rgb(0xb4751f), rgb(0xc8862c), 0.16),
        (_, AccentName::Violet) => (rgb(0x7b52d3), rgb(0x8b64e0), 0.18),
        (_, AccentName::Rose) => (rgb(0xc04a6b), rgb(0xcf5c7c), 0.16),
    }
}

fn build_colors(mode: ResolvedTheme, accent: AccentName) -> Colors {
    let (accent, accent_hover, accent_soft_alpha) = accent_palette(mode, accent);

    match mode {
        ResolvedTheme::Dark => Colors {
            bg_win: rgb(0x1b1b1d),
            bg_bar: rgb(0x232325),
            bg_sidebar: rgb(0x262628),
            bg_canvas: rgb(0x1c1c1e),
            bg_elevated: rgb(0x303032),
            bg_hover: rgba(0xffffff0e),
            bg_active: rgba(0xffffff17),
            bg_inset: rgba(0x78788033),
            bg_raise: rgb(0x3a3a3c),

            text_1: rgb(0xf5f5f7),
            text_body: rgb(0xe7e7ec),
            text_2: rgb(0xa1a1a6),
            text_3: rgb(0x6e6e73),

            stroke: rgba(0xffffff16),
            stroke_strong: rgba(0xffffff24),

            accent,
            accent_hover,
            accent_soft: with_alpha(accent, accent_soft_alpha),
            accent_ink: rgb(0x1b1b1d),

            danger: rgb(0xff453a),
            modified: rgb(0xd9a15a),
            selection: with_alpha(accent, 0.32),
            selection_focused: with_alpha(accent, 0.42),

            titlebar_bg: rgb(0x232325),

            quote_rule: with_alpha(accent, 0.55),
            quote_wash: with_alpha(accent, 0.08),
            quote_ink: mix(rgb(0xe7e7ec), accent, 0.14),
            quote_glyph: with_alpha(accent, 0.42),
        },
        ResolvedTheme::Light => Colors {
            bg_win: rgb(0xe7e7e9),
            bg_bar: rgb(0xf2f2f4),
            bg_sidebar: rgb(0xf1f1f3),
            bg_canvas: rgb(0xffffff),
            bg_elevated: rgb(0xffffff),
            bg_hover: rgba(0x0000000b),
            bg_active: rgba(0x00000013),
            bg_inset: rgba(0x78788024),
            bg_raise: rgb(0xffffff),

            text_1: rgb(0x1d1d1f),
            text_body: rgb(0x2b2b2e),
            text_2: rgb(0x6e6e73),
            text_3: rgb(0x9a9aa0),

            stroke: rgba(0x00000016),
            stroke_strong: rgba(0x00000029),

            accent,
            accent_hover,
            accent_soft: with_alpha(accent, accent_soft_alpha),
            accent_ink: rgb(0xffffff),

            danger: rgb(0xd70015),
            modified: rgb(0xa8620f),
            selection: with_alpha(accent, 0.22),
            selection_focused: with_alpha(accent, 0.30),

            titlebar_bg: rgb(0xf2f2f4),

            quote_rule: with_alpha(accent, 0.62),
            quote_wash: with_alpha(accent, 0.09),
            quote_ink: mix(rgb(0x2b2b2e), accent, 0.16),
            quote_glyph: with_alpha(accent, 0.34),
        },
        ResolvedTheme::Sepia => Colors {
            bg_win: rgb(0xece2ce),
            bg_bar: rgb(0xf6efe0),
            bg_sidebar: rgb(0xf3ebda),
            bg_canvas: rgb(0xfaf3e2),
            bg_elevated: rgb(0xfffdf7),
            bg_hover: rgba(0x5a46280e),
            bg_active: rgba(0x5a462817),
            bg_inset: rgba(0x785f3721),
            bg_raise: rgb(0xfffdf7),

            text_1: rgb(0x38301f),
            text_body: rgb(0x453c2b),
            text_2: rgb(0x6b5f4a),
            text_3: rgb(0x9a8c72),

            stroke: rgba(0x5a46281f),
            stroke_strong: rgba(0x5a462833),

            accent,
            accent_hover,
            accent_soft: with_alpha(accent, accent_soft_alpha),
            accent_ink: rgb(0xfdf8ec),

            danger: rgb(0xb3261e),
            modified: rgb(0x8a5a12),
            selection: with_alpha(accent, 0.22),
            selection_focused: with_alpha(accent, 0.30),

            titlebar_bg: rgb(0xf6efe0),

            quote_rule: with_alpha(accent, 0.62),
            quote_wash: with_alpha(accent, 0.10),
            quote_ink: mix(rgb(0x453c2b), accent, 0.16),
            quote_glyph: with_alpha(accent, 0.34),
        },
    }
}

fn build_diff(mode: ResolvedTheme) -> DiffTokens {
    match mode {
        ResolvedTheme::Dark => DiffTokens {
            add: rgb(0x93b29a),
            del: rgb(0xe06c75),
            hunk: rgb(0x6ea8f0),
            add_bg: rgba(0x93b29a24),
            del_bg: rgba(0xe06c7524),
            add_mark: rgba(0x93b29a5c),
            del_mark: rgba(0xe06c7557),
        },
        ResolvedTheme::Light => DiffTokens {
            add: rgb(0x3f8f4a),
            del: rgb(0xc0392b),
            hunk: rgb(0x0071e3),
            add_bg: rgba(0x3f8f4a1f),
            del_bg: rgba(0xc0392b1a),
            add_mark: rgba(0x3f8f4a47),
            del_mark: rgba(0xc0392b3d),
        },
        ResolvedTheme::Sepia => DiffTokens {
            add: rgb(0x3f7a45),
            del: rgb(0xb3261e),
            hunk: rgb(0x2f5fb0),
            add_bg: rgba(0x3f7a4521),
            del_bg: rgba(0xb3261e1a),
            add_mark: rgba(0x3f7a454d),
            del_mark: rgba(0xb3261e3d),
        },
    }
}

fn build_markdown(mode: ResolvedTheme) -> MarkdownTokens {
    match mode {
        ResolvedTheme::Dark => MarkdownTokens {
            hash: rgb(0xe58aa0),
            quote: rgb(0x6ea8f0),
            list: rgb(0xd9a15a),
            emphasis: rgb(0xb39ce8),
            code: rgb(0x98c379),
            link: rgb(0x56b6c2),
            url: rgb(0x8b949e),
            info: rgb(0xd19a66),
            escape: rgb(0xc678dd),
        },
        ResolvedTheme::Light => MarkdownTokens {
            hash: rgb(0xc04a6b),
            quote: rgb(0x0071e3),
            list: rgb(0xa8620f),
            emphasis: rgb(0x7b52d3),
            code: rgb(0x3f8f4a),
            link: rgb(0x0b7d99),
            url: rgb(0x8a8a90),
            info: rgb(0x986801),
            escape: rgb(0xa626a4),
        },
        ResolvedTheme::Sepia => MarkdownTokens {
            hash: rgb(0xb3455f),
            quote: rgb(0x2f5fb0),
            list: rgb(0x8a5a12),
            emphasis: rgb(0x6b45bd),
            code: rgb(0x3f7a45),
            link: rgb(0x0b6b80),
            url: rgb(0x8f8268),
            info: rgb(0x8a5a12),
            escape: rgb(0x8b3a8b),
        },
    }
}

fn build_code(mode: ResolvedTheme) -> CodeTokens {
    match mode {
        ResolvedTheme::Dark => CodeTokens {
            keyword: rgb(0xc678dd),
            string: rgb(0x98c379),
            number: rgb(0xd19a66),
            comment: rgb(0x7f848e),
            function: rgb(0x61afef),
            attribute: rgb(0xe5c07b),
            ty: rgb(0x56b6c2),
        },
        ResolvedTheme::Light => CodeTokens {
            keyword: rgb(0xa626a4),
            string: rgb(0x3f8f4a),
            number: rgb(0x986801),
            comment: rgb(0x9a9ea6),
            function: rgb(0x3a6fd8),
            attribute: rgb(0xb06f00),
            ty: rgb(0x0b7d99),
        },
        ResolvedTheme::Sepia => CodeTokens {
            keyword: rgb(0x8b3a8b),
            string: rgb(0x3f7a45),
            number: rgb(0x8a5a12),
            comment: rgb(0x9b8f78),
            function: rgb(0x2f5fb0),
            attribute: rgb(0x8a5a12),
            ty: rgb(0x0b6b80),
        },
    }
}

fn build_shadows(mode: ResolvedTheme) -> Shadows {
    match mode {
        ResolvedTheme::Dark => Shadows {
            level_1: [
                Shadow {
                    color: rgba(0x00000066),
                    offset_x: 0.0,
                    offset_y: 1.0,
                    blur: 2.0,
                    spread: 0.0,
                },
                Shadow {
                    color: rgba(0x0000004d),
                    offset_x: 0.0,
                    offset_y: 6.0,
                    blur: 16.0,
                    spread: 0.0,
                },
            ],
            level_2: [
                Shadow {
                    color: rgba(0x0000008c),
                    offset_x: 0.0,
                    offset_y: 16.0,
                    blur: 48.0,
                    spread: 0.0,
                },
                Shadow {
                    color: rgba(0x00000066),
                    offset_x: 0.0,
                    offset_y: 2.0,
                    blur: 8.0,
                    spread: 0.0,
                },
            ],
            control: Shadow {
                color: rgba(0xffffff14),
                offset_x: 0.0,
                offset_y: 0.0,
                blur: 0.0,
                spread: 0.5,
            },
        },
        ResolvedTheme::Light => Shadows {
            level_1: [
                Shadow {
                    color: rgba(0x0000000f),
                    offset_x: 0.0,
                    offset_y: 1.0,
                    blur: 2.0,
                    spread: 0.0,
                },
                Shadow {
                    color: rgba(0x0000000d),
                    offset_x: 0.0,
                    offset_y: 4.0,
                    blur: 12.0,
                    spread: 0.0,
                },
            ],
            level_2: [
                Shadow {
                    color: rgba(0x00000029),
                    offset_x: 0.0,
                    offset_y: 12.0,
                    blur: 40.0,
                    spread: 0.0,
                },
                Shadow {
                    color: rgba(0x00000012),
                    offset_x: 0.0,
                    offset_y: 2.0,
                    blur: 6.0,
                    spread: 0.0,
                },
            ],
            control: Shadow {
                color: rgba(0x0000001a),
                offset_x: 0.0,
                offset_y: 0.0,
                blur: 0.0,
                spread: 0.5,
            },
        },
        ResolvedTheme::Sepia => Shadows {
            level_1: [
                Shadow {
                    color: rgba(0x5a462814),
                    offset_x: 0.0,
                    offset_y: 1.0,
                    blur: 2.0,
                    spread: 0.0,
                },
                Shadow {
                    color: rgba(0x5a46280f),
                    offset_x: 0.0,
                    offset_y: 4.0,
                    blur: 12.0,
                    spread: 0.0,
                },
            ],
            level_2: [
                Shadow {
                    color: rgba(0x5a46282e),
                    offset_x: 0.0,
                    offset_y: 12.0,
                    blur: 40.0,
                    spread: 0.0,
                },
                Shadow {
                    color: rgba(0x5a46281a),
                    offset_x: 0.0,
                    offset_y: 2.0,
                    blur: 6.0,
                    spread: 0.0,
                },
            ],
            control: Shadow {
                color: rgba(0x5a462824),
                offset_x: 0.0,
                offset_y: 0.0,
                blur: 0.0,
                spread: 0.5,
            },
        },
    }
}

fn build_metrics(size: SizeName, width: WidthName) -> Metrics {
    let (fs_body, fs_source) = match size {
        SizeName::S => (14.5, 12.5),
        SizeName::M => (16.0, 13.5),
        SizeName::L => (17.5, 15.0),
    };
    let measure = match width {
        WidthName::Narrow => 720.0,
        WidthName::Normal => 820.0,
        WidthName::Wide => 960.0,
    };

    Metrics {
        sp_1: 4.0,
        sp_2: 8.0,
        sp_3: 12.0,
        sp_4: 16.0,
        sp_6: 24.0,
        sp_8: 32.0,

        r_sm: 5.0,
        r_md: 7.0,
        r_lg: 10.0,
        r_xl: 14.0,

        h_bar: 40.0,
        h_ctl: 28.0,
        w_side: 268.0,
        measure,

        fs_meta: 11.0,
        fs_ui: 12.5,
        fs_ui_lg: 13.0,
        fs_body,
        fs_code: 13.0,
        fs_source,
        fs_title: 26.0,
        lh_source: 1.9,
    }
}

const MOTION: MotionTokens = MotionTokens {
    fast_ms: 120,
    mid_ms: 180,
    slow_ms: 240,
    slide_ms: 280,
    ease: [0.32, 0.72, 0.0, 1.0],
    ease_out: [0.16, 1.0, 0.3, 1.0],
};

impl Theme {
    pub fn new(mode: ResolvedTheme, accent: AccentName, size: SizeName, width: WidthName) -> Theme {
        Theme {
            mode,
            accent_name: accent,
            size,
            width,
            colors: build_colors(mode, accent),
            markdown: build_markdown(mode),
            code: build_code(mode),
            diff: build_diff(mode),
            shadows: build_shadows(mode),
            metrics: build_metrics(size, width),
            motion: MOTION,
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]
mod tests {
    use super::*;

    fn theme(mode: ResolvedTheme) -> Theme {
        Theme::new(mode, AccentName::Talc, SizeName::M, WidthName::Normal)
    }

    #[test]
    fn dark_palette_matches_the_css_tokens() {
        let colors = theme(ResolvedTheme::Dark).colors;
        assert_eq!(colors.bg_win, rgb(0x1b1b1d));
        assert_eq!(colors.bg_bar, rgb(0x232325));
        assert_eq!(colors.text_1, rgb(0xf5f5f7));
        assert_eq!(colors.accent, rgb(0x93b29a));
        assert_eq!(colors.accent_hover, rgb(0xa6c3ac));
    }

    #[test]
    fn light_and_sepia_canvases_differ() {
        assert_eq!(theme(ResolvedTheme::Light).colors.bg_canvas, rgb(0xffffff));
        assert_eq!(theme(ResolvedTheme::Sepia).colors.bg_canvas, rgb(0xfaf3e2));
    }

    #[test]
    fn accent_override_uses_the_theme_specific_tint() {
        let dark_blue = Theme::new(
            ResolvedTheme::Dark,
            AccentName::Blue,
            SizeName::M,
            WidthName::Normal,
        );
        assert_eq!(dark_blue.colors.accent, rgb(0x6ea8f0), "深色底要提亮一档");

        let light_blue = Theme::new(
            ResolvedTheme::Light,
            AccentName::Blue,
            SizeName::M,
            WidthName::Normal,
        );
        assert_eq!(light_blue.colors.accent, rgb(0x0071e3), "浅色用整套主色");

        let dark_green = Theme::new(
            ResolvedTheme::Dark,
            AccentName::Green,
            SizeName::M,
            WidthName::Normal,
        );
        assert_eq!(
            dark_green.colors.accent,
            theme(ResolvedTheme::Dark).colors.accent,
            "green 与默认灰绿是同一个色值"
        );
    }

    #[test]
    fn size_and_width_settings_drive_typography_and_measure() {
        let small = Theme::new(
            ResolvedTheme::Dark,
            AccentName::Talc,
            SizeName::S,
            WidthName::Narrow,
        );
        assert_eq!(small.metrics.fs_body, 14.5);
        assert_eq!(small.metrics.fs_source, 12.5);
        assert_eq!(small.metrics.measure, 720.0);

        let large = Theme::new(
            ResolvedTheme::Dark,
            AccentName::Talc,
            SizeName::L,
            WidthName::Wide,
        );
        assert_eq!(large.metrics.fs_body, 17.5);
        assert_eq!(large.metrics.measure, 960.0);
    }

    #[test]
    fn accent_soft_is_a_translucent_accent_not_a_flat_grey() {
        let colors = theme(ResolvedTheme::Dark).colors;
        assert_eq!(colors.accent_soft.r, colors.accent.r);
        assert!(colors.accent_soft.a > 0.1 && colors.accent_soft.a < 0.3);
    }

    #[test]
    fn selection_is_stronger_than_the_soft_accent() {
        let colors = theme(ResolvedTheme::Dark).colors;
        assert!(colors.selection.a > colors.accent_soft.a);
        assert!(colors.selection_focused.a > colors.selection.a);
    }

    #[test]
    fn mix_interpolates_both_colour_and_alpha() {
        let black = rgba(0x000000ff);
        let white = rgba(0xffffffff);
        let halfway = mix(black, white, 0.5);
        assert!((halfway.r - 0.5).abs() < 1e-6, "中点是中灰");
        assert!((halfway.g - 0.5).abs() < 1e-6);
        assert_eq!(halfway.a, 1.0);

        let transparent = rgba(0xffffff00);
        let solid = rgba(0xffffff80);
        let half = mix(transparent, solid, 0.5);
        assert!((half.a - 0.25).abs() < 0.01);
    }

    #[test]
    fn markdown_tokens_differ_between_light_and_dark() {
        let dark = theme(ResolvedTheme::Dark).markdown;
        let light = theme(ResolvedTheme::Light).markdown;
        assert_ne!(dark.hash, light.hash);
        assert_ne!(dark.code, light.code);
    }
}

/// 组件库有自己的一套主题全局变量：把 crate 令牌同步过去，
/// 否则 Input / Editor / 菜单等控件会用组件库默认的浅色主题。
pub fn sync_component_theme(source: &Theme, cx: &mut gpui_kit::App) {
    use gpui_kit::component::Theme as ComponentTheme;
    use gpui_kit::px;

    let colors = source.colors;
    let metrics = source.metrics;
    let theme = ComponentTheme::global_mut(cx);

    theme.font_family = FONT_UI.into();
    theme.mono_font_family = FONT_MONO.into();
    theme.font_size = px(metrics.fs_body);
    theme.mono_font_size = px(metrics.fs_code);
    theme.radius = px(metrics.r_sm);
    theme.radius_lg = px(metrics.r_lg);

    theme.colors.background = colors.bg_canvas.into();
    theme.colors.foreground = colors.text_body.into();
    theme.colors.border = colors.stroke.into();
    theme.colors.accent = colors.accent.into();
    theme.colors.accent_foreground = colors.accent_ink.into();
    theme.colors.muted = colors.bg_inset.into();
    theme.colors.muted_foreground = colors.text_3.into();
    theme.colors.primary = colors.accent.into();
    theme.colors.primary_foreground = colors.accent_ink.into();
    theme.colors.selection = colors.selection.into();
    theme.colors.caret = colors.accent.into();
    theme.colors.danger = colors.danger.into();
    theme.colors.secondary = colors.bg_elevated.into();
    theme.colors.secondary_foreground = colors.text_1.into();
    theme.colors.button = colors.bg_elevated.into();
    theme.colors.button_hover = colors.bg_hover.into();
    theme.colors.button_active = colors.bg_active.into();
    theme.colors.button_foreground = colors.text_1.into();
}

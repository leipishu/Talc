//! 主窗口：P3a 的基座壳。
//!
//! 这一版只做三件事：开一个原生窗口、用 `Theme` 画出外壳骨架、证明主题令牌可切换。
//! 标题栏、侧栏、标签条等真实界面在 P3b 迁移；这里刻意不引入 WebView，也不启动前端构建产物。

mod shell;
mod theme;

use gpui_kit::{AppContext, Bounds, WindowAppearance, WindowBounds, WindowOptions, px, size};
use talc_app::settings;
use talc_app::settings::ThemeMode;

use shell::Shell;
use theme::Theme;

/// 截图与视觉对比用：`TALC_THEME=light|sepia|dark` 覆盖主题；交互式切换仍在标题栏。
fn theme_override() -> Option<ThemeMode> {
    match std::env::var("TALC_THEME").ok()?.as_str() {
        "dark" => Some(ThemeMode::Dark),
        "light" => Some(ThemeMode::Light),
        "sepia" => Some(ThemeMode::Sepia),
        _ => None,
    }
}

fn main() {
    gpui_kit::application().run(|cx| {
        gpui_kit::init(cx);

        // 设置还没接本机存储：P3a 先走默认值，P3b 换成真实读写。
        let mut appearance = settings::load(None, None).settings.appearance;
        if let Some(mode) = theme_override() {
            appearance.theme = mode;
        }
        let system_dark = matches!(
            cx.window_appearance(),
            WindowAppearance::Dark | WindowAppearance::VibrantDark
        );
        let theme = Theme::from_settings(
            appearance.theme,
            system_dark,
            appearance.accent,
            appearance.size,
            appearance.width,
        );

        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds::centered(
                None,
                size(px(1180.0), px(760.0)),
                cx,
            ))),
            // 自绘标题栏：与 WebView 版本的 40px 顶栏对齐，系统标题栏不再叠一层。
            titlebar: None,
            ..Default::default()
        };

        if let Err(error) =
            gpui_kit::open_window(options, cx, |_window, cx| cx.new(|_cx| Shell::new(theme)))
        {
            eprintln!("无法创建主窗口：{error}");
            return;
        }

        cx.activate(true);
    });
}

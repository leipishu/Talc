//! Talc 的 GPUI 桌面壳。P3b：笔记主界面接真实库。

mod assets;
mod attachments_panel;
mod git_panel;
mod graph_panel;
mod help_panel;
mod icons;
mod markdown;
mod new_note_panel;
mod search_panel;
mod settings_panel;
mod shell;
mod snapshots_panel;
mod storage;
mod theme;
mod workspace;

use gpui_kit::{AppContext, Bounds, WindowBounds, WindowOptions, px, size};
use std::path::Path;

use workspace::Workspace;

fn main() {
    gpui_kit::application()
        .with_assets(assets::Icons)
        .run(|cx| {
            gpui_kit::init(cx);

            let workspace = cx.new(|_cx| Workspace::new());
            // 视觉对比用：TALC_OPEN=path 启动即打开一篇，方便截图固定画面。
            if let Ok(path) = std::env::var("TALC_OPEN") {
                workspace.update(cx, |workspace, cx| {
                    workspace.open_path(Path::new(&path), cx);
                });
            }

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

            if let Err(error) = gpui_kit::open_window(options, cx, |_window, _cx| workspace.clone())
            {
                eprintln!("无法创建主窗口：{error}");
                return;
            }

            cx.activate(true);
        });
}

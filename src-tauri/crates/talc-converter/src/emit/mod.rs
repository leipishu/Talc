//! 各格式的渲染后端。IR 进来，字节出去——写盘与路径策略在 `lib.rs`。

pub mod docx;
pub mod highlight;
pub mod html;
pub mod html_css;
pub mod html_util;
pub mod md;
pub mod xlsx;

/// 按选项算出的"纸面"主题。HTML 尊重深浅色，Word 永远走打印主题。
pub fn print_theme(options: &crate::api::ExportOptions) -> crate::theme::Theme {
    crate::theme::Theme::print(options.scale, options.line_height)
}

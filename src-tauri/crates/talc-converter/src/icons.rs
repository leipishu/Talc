//! GitHub 提示块的 Octicon 图标。
//!
//! 路径与 `src/doc/callouts.ts` 的 `CALLOUT_ICON_PATHS` 一一对应，颜色由调用方
//! 通过 `currentColor` / 主题色注入，保证编辑器、预览、HTML/PDF 与 Word 用同一套图标。
//! PNG 由同一份路径按 `theme.rs` 的浅色令牌预栅格化（`assets/icons/*.png`），
//! 供只认位图的 docx-rs 使用。

use crate::ir::CalloutKind;

/// 16px Octicon 路径：info / light-bulb / report / alert / stop。
const PATHS: [&str; 5] = [
    // note — info
    "M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM6.5 7.75A.75.75 0 0 1 7.25 7h1a.75.75 0 0 1 .75.75v2.75h.25a.75.75 0 0 1 0 1.5h-2a.75.75 0 0 1 0-1.5h.25v-2h-.25a.75.75 0 0 1-.75-.75ZM8 6a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z",
    // tip — light-bulb
    "M8 1.5c-2.363 0-4 1.69-4 3.75 0 .984.424 1.625.984 2.304l.214.253c.223.264.47.556.673.848.284.411.537.896.621 1.49a.75.75 0 0 1-1.484.211c-.04-.282-.163-.547-.37-.847a8.456 8.456 0 0 0-.542-.68c-.084-.1-.173-.205-.268-.32C3.201 7.75 2.5 6.766 2.5 5.25 2.5 2.31 4.863 0 8 0s5.5 2.31 5.5 5.25c0 1.516-.701 2.5-1.328 3.259-.095.115-.184.22-.268.319-.207.245-.383.453-.541.681-.208.3-.33.565-.37.847a.751.751 0 0 1-1.485-.212c.084-.593.337-1.078.621-1.489.203-.292.45-.584.673-.848.075-.088.147-.173.213-.253.561-.679.985-1.32.985-2.304 0-2.06-1.637-3.75-4-3.75ZM5.75 12h4.5a.75.75 0 0 1 0 1.5h-4.5a.75.75 0 0 1 0-1.5ZM6 15.25a.75.75 0 0 1 .75-.75h2.5a.75.75 0 0 1 0 1.5h-2.5a.75.75 0 0 1-.75-.75Z",
    // important — report
    "M1.75 1h12.5c.966 0 1.75.784 1.75 1.75v8.5A1.75 1.75 0 0 1 14.25 13H8.061l-2.574 2.573A1.458 1.458 0 0 1 3 14.543V13H1.75A1.75 1.75 0 0 1 0 11.25v-8.5C0 1.784.784 1 1.75 1ZM1.5 2.75v8.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h6.5a.25.25 0 0 0 .25-.25v-8.5a.25.25 0 0 0-.25-.25H1.75a.25.25 0 0 0-.25.25ZM8.75 3.75v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 9a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z",
    // warning — alert
    "M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.446 0L1.716 13.13a.25.25 0 0 0 .22.37h12.128a.25.25 0 0 0 .22-.37ZM8 5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 8 5Zm0 7.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z",
    // caution — stop
    "M4.47.22A.749.749 0 0 1 5 0h6c.199 0 .389.079.53.22l4.25 4.25c.141.14.22.331.22.53v6a.749.749 0 0 1-.22.53l-4.25 4.25A.749.749 0 0 1 11 16H5a.749.749 0 0 1-.53-.22L.22 11.53A.749.749 0 0 1 0 11V5c0-.199.079-.389.22-.53Zm.84 1.28L1.5 5.31v5.38l3.81 3.81h5.38l3.81-3.81V5.31L10.69 1.5ZM8 4a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 8 4Zm0 8a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z",
];

fn index(kind: CalloutKind) -> usize {
    match kind {
        CalloutKind::Note => 0,
        CalloutKind::Tip => 1,
        CalloutKind::Important => 2,
        CalloutKind::Warning => 3,
        CalloutKind::Caution => 4,
    }
}

/// 内联 SVG，颜色继承父级 `currentColor`（HTML 的 `.callout__title` 已设为类型色）。
pub fn svg(kind: CalloutKind) -> String {
    format!(
        "<svg class=\"octicon\" viewBox=\"0 0 16 16\" width=\"16\" height=\"16\" \
         aria-hidden=\"true\" fill=\"currentColor\" style=\"display:block;flex:none\">\
         <path fill-rule=\"evenodd\" d=\"{}\"></path></svg>",
        PATHS[index(kind)]
    )
}

/// Word 用的 16×16 PNG（按浅色主题类型色着色）。
pub fn png(kind: CalloutKind) -> &'static [u8] {
    match kind {
        CalloutKind::Note => include_bytes!("../assets/icons/note.png"),
        CalloutKind::Tip => include_bytes!("../assets/icons/tip.png"),
        CalloutKind::Important => include_bytes!("../assets/icons/important.png"),
        CalloutKind::Warning => include_bytes!("../assets/icons/warning.png"),
        CalloutKind::Caution => include_bytes!("../assets/icons/caution.png"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_icons_have_svg_and_png() {
        for kind in [
            CalloutKind::Note,
            CalloutKind::Tip,
            CalloutKind::Important,
            CalloutKind::Warning,
            CalloutKind::Caution,
        ] {
            assert!(svg(kind).contains("fill-rule=\"evenodd\""));
            assert!(svg(kind).contains("<path "));
            assert!(png(kind).starts_with(b"\x89PNG"));
        }
    }
}

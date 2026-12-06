//! 共用小控件：把组件库的 `Input` 包进应用主题的输入框外壳。
//!
//! 组件库默认样式（原生外观 + 内建边框）和原版的 `.ngraph__input` 差得远：
//! 这里统一成 28px 高、`bg-inset` 底、1px `stroke` 边、`r-md` 圆角。

use gpui_kit::component::input::{Input, InputState};
use gpui_kit::{AnyElement, DefiniteLength, Entity, div, prelude::*, px};

use crate::theme::{Colors, Metrics};

pub fn field(
    input: &Entity<InputState>,
    colors: Colors,
    metrics: Metrics,
    width: f32,
) -> AnyElement {
    div()
        .when(width > 0.0, |el| el.w(px(width)))
        .h(px(metrics.h_ctl))
        .px(px(8.0))
        .flex()
        .items_center()
        .rounded(px(metrics.r_md))
        .bg(colors.bg_inset)
        .border_1()
        .border_color(colors.stroke)
        .child(
            Input::new(input)
                .appearance(false)
                .bordered(false)
                .h(DefiniteLength::Fraction(1.0)),
        )
        .into_any_element()
}

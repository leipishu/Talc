//! 三套后端共用的样式令牌。
//!
//! 数值来自 `src/styles/tokens.css` 的浅色主题：导出的东西是拿去打印、发给别人、
//! 放进仓库的，不该跟着用户当前的深色偏好走——深色只对 HTML 生效。

use crate::api::ExportTheme;
use crate::ir::{CalloutKind, ContainerKind};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rgb {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

impl Rgb {
    pub const fn new(r: u8, g: u8, b: u8) -> Self {
        Self { r, g, b }
    }

    /// `RRGGBB`，Word 的颜色属性要这个格式。
    pub fn hex(self) -> String {
        format!("{:02X}{:02X}{:02X}", self.r, self.g, self.b)
    }

    pub fn css(self) -> String {
        format!("#{:02x}{:02x}{:02x}", self.r, self.g, self.b)
    }

    /// 与另一色按 `t`（0–1）线性混合：callout 底色就是类型色兑白。
    pub fn mix(self, other: Rgb, t: f32) -> Rgb {
        let t = t.clamp(0.0, 1.0);
        let blend = |a: u8, b: u8| (f32::from(a) * (1.0 - t) + f32::from(b) * t).round() as u8;
        Rgb::new(
            blend(self.r, other.r),
            blend(self.g, other.g),
            blend(self.b, other.b),
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Theme {
    pub paper: Rgb,
    pub ink: Rgb,
    pub ink_strong: Rgb,
    pub muted: Rgb,
    pub inset: Rgb,
    pub stroke: Rgb,
    pub accent: Rgb,
    pub link: Rgb,
    /// note / tip / important / warning / caution
    pub callouts: [Rgb; 5],
    /// 正文磅值（Word/PDF 共用；HTML 由 CSS 换算成 px）
    pub body_pt: f32,
    pub code_pt: f32,
    pub line_height: f32,
}

pub const LIGHT: Theme = Theme {
    paper: Rgb::new(0xff, 0xff, 0xff),
    ink: Rgb::new(0x2b, 0x2b, 0x2e),
    ink_strong: Rgb::new(0x1d, 0x1d, 0x1f),
    muted: Rgb::new(0x6e, 0x6e, 0x73),
    inset: Rgb::new(0xeb, 0xeb, 0xed),
    stroke: Rgb::new(0xe0, 0xe0, 0xe3),
    accent: Rgb::new(0x5e, 0x7a, 0x66),
    link: Rgb::new(0x00, 0x71, 0xe3),
    callouts: [
        Rgb::new(0x00, 0x71, 0xe3),
        Rgb::new(0x5e, 0x7a, 0x66),
        Rgb::new(0x7b, 0x52, 0xd3),
        Rgb::new(0xb4, 0x75, 0x1f),
        Rgb::new(0xd7, 0x00, 0x15),
    ],
    body_pt: 10.5,
    code_pt: 9.0,
    line_height: 1.68,
};

pub const DARK: Theme = Theme {
    paper: Rgb::new(0x1c, 0x1c, 0x1e),
    ink: Rgb::new(0xe7, 0xe7, 0xec),
    ink_strong: Rgb::new(0xf5, 0xf5, 0xf7),
    muted: Rgb::new(0x9a, 0x9a, 0xa2),
    inset: Rgb::new(0x2a, 0x2a, 0x2d),
    stroke: Rgb::new(0x3a, 0x3a, 0x3e),
    accent: Rgb::new(0x93, 0xb2, 0x9a),
    link: Rgb::new(0x6e, 0xa8, 0xf0),
    callouts: [
        Rgb::new(0x6e, 0xa8, 0xf0),
        Rgb::new(0x93, 0xb2, 0x9a),
        Rgb::new(0xb3, 0x9c, 0xe8),
        Rgb::new(0xd9, 0xa1, 0x5a),
        Rgb::new(0xff, 0x45, 0x3a),
    ],
    body_pt: 10.5,
    code_pt: 9.0,
    line_height: 1.68,
};

impl Theme {
    fn scaled(mut self, scale: f32, line_height: f32) -> Self {
        let factor = scale.clamp(0.85, 1.25);
        self.body_pt = (self.body_pt * factor * 10.0).round() / 10.0;
        self.code_pt = (self.code_pt * factor * 10.0).round() / 10.0;
        self.line_height =
            (self.line_height * line_height.clamp(0.85, 1.35) * 100.0).round() / 100.0;
        self
    }

    /// Word / PDF 永远拿打印主题：深色导出成黑底，打印出来是一张黑纸。
    pub fn print(scale: f32, line_height: f32) -> Self {
        LIGHT.scaled(scale, line_height)
    }

    /// HTML 尊重用户选择。
    pub fn web(theme: ExportTheme, scale: f32, line_height: f32) -> Self {
        let base = match theme {
            ExportTheme::Dark => DARK,
            ExportTheme::Light | ExportTheme::Print => LIGHT,
        };
        base.scaled(scale, line_height)
    }

    pub fn callout(&self, kind: CalloutKind) -> Rgb {
        match kind {
            CalloutKind::Note => self.callouts[0],
            CalloutKind::Tip => self.callouts[1],
            CalloutKind::Important => self.callouts[2],
            CalloutKind::Warning => self.callouts[3],
            CalloutKind::Caution => self.callouts[4],
        }
    }

    /// callout 的底色：类型色 12% 兑纸色，与 `panels.css` 的 `--callout-bg` 同浓度。
    pub fn callout_wash(&self, kind: CalloutKind) -> Rgb {
        self.paper.mix(self.callout(kind), 0.12)
    }

    /// `:::` 容器的主题色：`details` 用中性灰（`--text-2`），其余复用提示块色。
    pub fn container(&self, kind: ContainerKind) -> Rgb {
        match kind.tone() {
            Some(tone) => self.callout(tone),
            None => self.muted,
        }
    }

    /// 容器底色：类型色 10% 兑纸色，对应 `containerPreviewStyle` 的 10% 浅洗。
    pub fn container_wash(&self, kind: ContainerKind) -> Rgb {
        self.paper.mix(self.container(kind), 0.10)
    }

    /// 容器描边：类型色 45% 兑纸色，对应 `containerPreviewStyle` 的 45% 描边。
    pub fn container_border(&self, kind: ContainerKind) -> Rgb {
        self.paper.mix(self.container(kind), 0.45)
    }

    pub fn heading_pt(&self, level: u8) -> f32 {
        let base = self.body_pt;
        match level {
            1 => base * 2.1,
            2 => base * 1.62,
            3 => base * 1.34,
            4 => base * 1.16,
            5 => base * 1.05,
            _ => base,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mix_moves_towards_target() {
        let white = Rgb::new(255, 255, 255);
        let black = Rgb::new(0, 0, 0);
        assert_eq!(black.mix(white, 0.5), Rgb::new(128, 128, 128));
    }

    #[test]
    fn print_theme_is_always_light() {
        assert_eq!(Theme::print(1.0, 1.0).paper, LIGHT.paper);
    }

    #[test]
    fn scale_is_clamped() {
        assert!(Theme::print(9.0, 1.0).body_pt <= LIGHT.body_pt * 1.25 + 0.1);
    }
}

//! 图标资源：把 `src/ui/icons.tsx` 的 16×16 描边图标编译进二进制。
//!
//! 资源名约定 `icons/IconX.svg`，由 `tools/icons-to-svg.mjs` 生成；GPUI 通过
//! [`AssetSource`] 取用，`svg().path("icons/IconX.svg")` 即可渲染，颜色由 `currentColor` 继承。

use std::borrow::Cow;

use gpui_kit::{AssetSource, SharedString};

use crate::icons::ICONS;

pub struct Icons;

impl AssetSource for Icons {
    fn load(&self, path: &str) -> anyhow::Result<Option<Cow<'static, [u8]>>> {
        let name = path.trim_start_matches('/');
        let name = name.strip_prefix("icons/").unwrap_or(name);

        Ok(ICONS
            .iter()
            .find(|(icon, _)| format!("{icon}.svg") == name)
            .map(|(_, bytes)| Cow::Borrowed(*bytes)))
    }

    fn list(&self, path: &str) -> anyhow::Result<Vec<SharedString>> {
        let dir = path.trim_start_matches('/').trim_end_matches('/');
        if !dir.is_empty() && dir != "icons" {
            return Ok(Vec::new());
        }
        Ok(ICONS
            .iter()
            .map(|(icon, _)| SharedString::from(format!("icons/{icon}.svg")))
            .collect())
    }
}

//! 从框架脚手架创建站点。
//!
//! 只写「最小可运行骨架」：让 `profile::detect` 认得出的标记文件、内容目录、
//! 一篇起始文章，以及框架自己的模板目录。**不跑** `hugo new site` 或
//! `npx create-*`：那要求用户先装好工具链，而"新建一个博客"不该以
//! 「装好 Node / Hugo」为前提。写出来的骨架可以直接被站点面板识别、
//! 被 Git 面板提交；需要依赖的框架同时写 `package.json`，装不装由用户决定。
//!
//! 图标只做一件事：把用户选的图片复制到框架约定的静态目录。没有一套
//! 跨框架通用的 favicon 配置键，硬塞进去只会写坏别人的配置——路径写进
//! 配置的那两个框架（VitePress / VuePress 的 `logo`）才写。

mod astro;
mod docusaurus;
mod hexo;
mod hugo;
mod vitepress;
mod vuepress;

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use talc_core::{codes, AppError, Result};
use ts_rs::TS;

use crate::profile::detect;

/// 能脚手架出来的框架。与 `profile::detect` 认识的六个一一对应：
/// 能识别的才值得创建，否则建完自己也读不出来。
pub const FRAMEWORKS: [&str; 6] = [
    "hugo",
    "hexo",
    "vitepress",
    "vuepress",
    "docusaurus",
    "astro",
];

/// 创建站点的输入。字段名跨 IPC 保持 snake_case，与其它绑定一致。
#[derive(Debug, Clone, Deserialize, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct NewSiteOptions {
    /// 站点根目录的绝对路径。不存在就创建，存在且为空也照写。
    pub root: String,
    /// `FRAMEWORKS` 里的一个。
    pub framework: String,
    pub title: String,
    pub description: String,
    /// 站点地址。结尾是否带斜杠由框架自己决定，这里只负责写进去。
    pub base_url: String,
    pub author: String,
    /// 站点默认语言，如 `zh-CN`。
    pub language: String,
    /// 起始文章的日期 `YYYY-MM-DD`。时区由调用方决定，crate 不碰时钟。
    pub date: String,
    /// 图标源文件的绝对路径。空 / `None` 表示不写图标。
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct NewSite {
    pub root: String,
    pub framework: String,
    /// 写出去的文件数。界面用它说"创建了 N 个文件"。
    pub files: u32,
}

/// 写文件的上下文：各框架只管"写什么"，计数、建目录与错误码收在这里。
pub(super) struct Writer {
    root: PathBuf,
    files: u32,
}

impl Writer {
    fn new(root: &Path) -> Self {
        Self {
            root: root.to_path_buf(),
            files: 0,
        }
    }

    /// 写一份文本文件，父目录按需创建。换行统一成 `\n`：模板里全是 LF，
    /// 落到 Windows 上被 `write` 原样写出，Git 也不会因为 CRLF 报整份差异。
    pub(super) fn write(&mut self, relative: &str, text: &str) -> Result<()> {
        let target = self.root.join(relative);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
        }
        std::fs::write(&target, text.replace("\r\n", "\n"))
            .map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
        self.files += 1;
        Ok(())
    }

    /// 建一个空目录（内容目录、静态目录这类"存在即有意义"的目录）。
    pub(super) fn dir(&mut self, relative: &str) -> Result<()> {
        std::fs::create_dir_all(self.root.join(relative))
            .map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))
    }

    /// 复制图标。源文件读不出来不算致命错误：图标是锦上添花，
    /// 让整个创建流程因为它失败才是坏事。
    fn copy_icon(&mut self, source: &Path, relative: &str) -> Result<()> {
        let Ok(bytes) = std::fs::read(source) else {
            return Ok(());
        };
        if bytes.is_empty() {
            return Ok(());
        }
        let target = self.root.join(relative);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
        }
        std::fs::write(&target, bytes).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;
        self.files += 1;
        Ok(())
    }
}

/// 图标的落点与可用扩展名。扩展名不在表里就当没选过：
/// 把一个 `.exe` 复制成 `logo.exe` 再写进 `<img src>` 没有任何意义。
fn icon_target(framework: &str) -> Option<&'static str> {
    match framework {
        "hugo" => Some("static"),
        "hexo" => Some("source/images"),
        "vitepress" => Some("docs/public"),
        "vuepress" => Some("docs/.vuepress/public"),
        "docusaurus" => Some("static/img"),
        "astro" => Some("public"),
        _ => None,
    }
}

const ICON_EXTS: [&str; 6] = ["png", "jpg", "jpeg", "svg", "webp", "ico"];

/// 图标文件名（含扩展名）。小写化扩展名，其余部分固定成 `logo`：
/// 名字是给配置引用的，不该带上用户桌面上那一串随机字符。
fn icon_name(source: &Path) -> Option<String> {
    let ext = source.extension()?.to_str()?.to_ascii_lowercase();
    ICON_EXTS
        .contains(&ext.as_str())
        .then(|| format!("logo.{ext}"))
}

/// 给 TOML 的字符串字面量。只处理会破坏语法的三种字符：反斜杠、引号、换行。
pub(super) fn toml_string(value: &str) -> String {
    let escaped = value
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\n', "\\n")
        .replace('\r', "");
    format!("\"{escaped}\"")
}

/// 给 YAML 的单行标量。双引号里 `\` 与 `"` 必须转义，换行折成空格：
/// YAML 的多行标量要靠缩进，一行写完最不容易出错。
pub(super) fn yaml_string(value: &str) -> String {
    let escaped = value
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace(['\n', '\r'], " ");
    format!("\"{escaped}\"")
}

/// 给 JS / TS 字符串字面量。
pub(super) fn js_string(value: &str) -> String {
    let escaped = value
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace(['\n', '\r'], " ");
    format!("\"{escaped}\"")
}

/// 给 HTML 正文 / 属性。只转三种字符：它们一出现就会把标签或属性提前闭合。
pub(super) fn html_text(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// 目录名（也用作 npm 包名）：只留 ASCII 字母数字与连字符。
pub(super) fn package_name(title: &str, fallback: &str) -> String {
    let mut out = String::new();
    for ch in title.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.chars().take(40).collect()
    }
}

/// 建一个站点。返回写出去的文件数，供界面回报。
pub fn create_site(options: &NewSiteOptions) -> Result<NewSite> {
    let raw = options.root.trim();
    if raw.is_empty() {
        return Err(AppError::new(codes::PATH_EMPTY, "site root is empty"));
    }
    if !FRAMEWORKS.contains(&options.framework.as_str()) {
        return Err(AppError::new(
            codes::SITE_UNKNOWN_FRAMEWORK,
            options.framework.clone(),
        ));
    }

    let root = Path::new(raw);
    // 已经是一个站点就拒绝：再写一遍等于把用户的 `_config.yml` 换成模板，
    // 那是不可逆的破坏。空目录 / 不存在的目录才是创建的目标。
    if detect(root).is_some() {
        return Err(AppError::new(codes::SITE_EXISTS, raw.to_string()));
    }
    std::fs::create_dir_all(root).map_err(|err| AppError::io(codes::FILE_UNWRITABLE, &err))?;

    let icon = options
        .icon
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(Path::new)
        .and_then(|path| icon_name(path).map(|name| (path.to_path_buf(), name)));

    let mut writer = Writer::new(root);
    match options.framework.as_str() {
        "hugo" => hugo::write(&mut writer, options, icon.is_some())?,
        "hexo" => hexo::write(&mut writer, options)?,
        "vitepress" => vitepress::write(&mut writer, options, icon.is_some())?,
        "vuepress" => vuepress::write(&mut writer, options, icon.is_some())?,
        "docusaurus" => docusaurus::write(&mut writer, options, icon.is_some())?,
        "astro" => astro::write(&mut writer, options)?,
        other => {
            return Err(AppError::new(
                codes::SITE_UNKNOWN_FRAMEWORK,
                other.to_string(),
            ))
        }
    }

    if let (Some((source, name)), Some(dir)) = (icon, icon_target(&options.framework)) {
        writer.copy_icon(&source, &format!("{dir}/{name}"))?;
    }

    Ok(NewSite {
        root: raw.to_string(),
        framework: options.framework.clone(),
        files: writer.files,
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests;

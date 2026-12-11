//! 配置字典：把 YAML / TOML / JSON 里的键翻译成「人话」。
//!
//! 字典只描述「这个键是什么、值长什么样、改错会怎样」，不含任何文件内容。
//! 每个框架拥有自己的一套键（`config.hugo.*`、`config.hexo.*`…）：同一个键名在
//! 不同框架里语义不同（Hugo 的 `baseURL` 带结尾斜杠，Hexo 的 `url` 不带），
//! 共用一套文案一定会误导其中一方。文案以各自官方文档为准。

mod astro;
mod docusaurus;
mod hexo;
mod hugo;
mod vitepress;
mod vuepress;

use serde::Serialize;
use ts_rs::TS;

/// 控件类型。属性面板与配置表单共用同一套。
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum ConfigKind {
    Text,
    LongText,
    Flag,
    Number,
    List,
    KeyValue,
    Tree,
    Enum,
}

/// 改错的后果。界面按它决定要不要在行内标色、要不要二次确认。
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum Risk {
    Safe,
    AffectsUrls,
    AffectsDeploy,
    BreaksBuild,
}

/// 一条字典条目。编译期常量，零运行时解析。
pub struct ConfigField {
    /// 点分路径，如 `params.author`、`themeConfig.sidebar`。
    pub key: &'static str,
    /// i18n 键：`config.<framework>.<key>`，说明是它的 `.summary`。
    pub label: &'static str,
    pub kind: ConfigKind,
    pub example: Option<&'static str>,
    pub options: &'static [&'static str],
    pub risk: Risk,
    /// 官方文档锚点。`risk != Safe` 的条目必须有。
    pub doc: Option<&'static str>,
}

/// 跨 IPC 的形态：标签与说明都是 i18n 键，前端 `t()` 一次。
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ConfigFieldView {
    pub key: String,
    pub label: String,
    /// 约定：`<label>.summary`。字典不单独存，省一半常量。
    pub summary: String,
    pub kind: ConfigKind,
    pub example: Option<String>,
    pub options: Vec<String>,
    pub risk: Risk,
    pub doc: Option<String>,
}

impl ConfigField {
    fn view(&self) -> ConfigFieldView {
        ConfigFieldView {
            key: self.key.to_string(),
            label: self.label.to_string(),
            summary: format!("{}.summary", self.label),
            kind: self.kind,
            example: self.example.map(|value| value.to_string()),
            options: self
                .options
                .iter()
                .map(|item| (*item).to_string())
                .collect(),
            risk: self.risk,
            doc: self.doc.map(|value| value.to_string()),
        }
    }
}

/// 某个框架的字典。未识别 / 自定义站点没有字典，界面退回「按原文编辑」。
pub fn fields_for(id: &str) -> &'static [ConfigField] {
    match id {
        "hugo" => hugo::FIELDS,
        "hexo" => hexo::FIELDS,
        "vitepress" => vitepress::FIELDS,
        "vuepress" => vuepress::FIELDS,
        "docusaurus" => docusaurus::FIELDS,
        "astro" => astro::FIELDS,
        _ => &[],
    }
}

pub fn view(field: &ConfigField) -> ConfigFieldView {
    field.view()
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    const IDS: [&str; 6] = [
        "hugo",
        "hexo",
        "vitepress",
        "vuepress",
        "docusaurus",
        "astro",
    ];

    #[test]
    fn every_field_has_a_label_and_summary() {
        for id in IDS {
            for field in fields_for(id) {
                assert!(!field.label.is_empty(), "{id}:{} 缺标签", field.key);
                assert!(
                    field.label.starts_with("config."),
                    "{id}:{} 的标签必须是 i18n 键",
                    field.key
                );
                assert!(!field.key.is_empty(), "{id} 有空键");
            }
        }
    }

    /// 危险键必须带文档：用户要知道去哪里查。
    #[test]
    fn risky_fields_carry_a_doc_link() {
        for id in IDS {
            for field in fields_for(id) {
                if field.risk != Risk::Safe {
                    assert!(
                        field.doc.is_some(),
                        "{id}:{} 有风险但没有文档链接",
                        field.key
                    );
                }
            }
        }
    }

    #[test]
    fn keys_are_unique_inside_a_framework() {
        for id in IDS {
            let mut seen = std::collections::HashSet::new();
            for field in fields_for(id) {
                assert!(seen.insert(field.key), "{id} 重复的键 {}", field.key);
            }
        }
    }
}

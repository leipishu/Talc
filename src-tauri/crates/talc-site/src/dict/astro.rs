//! astro 的配置字典：键、中文标签、示例与风险。
//!
//! 只收录「改了有用」的键；嵌套结构只给说明，不给表单。

use super::{ConfigField, ConfigKind, Risk};

pub(super) const FIELDS: &[ConfigField] = &[
    ConfigField {
        key: "site",
        label: "config.term.baseurl",
        kind: ConfigKind::Text,
        example: Some("https://example.com"),
        options: &[],
        risk: Risk::AffectsUrls,
        doc: Some("https://docs.astro.build/en/reference/configuration-reference/"),
    },
    ConfigField {
        key: "base",
        label: "config.term.baseurl",
        kind: ConfigKind::Text,
        example: Some("/"),
        options: &[],
        risk: Risk::AffectsUrls,
        doc: Some("https://docs.astro.build/en/reference/configuration-reference/"),
    },
    ConfigField {
        key: "trailingSlash",
        label: "config.term.trailingslash",
        kind: ConfigKind::Enum,
        example: Some("always"),
        options: &[],
        risk: Risk::AffectsUrls,
        doc: Some("https://docs.astro.build/en/reference/configuration-reference/"),
    },
    ConfigField {
        key: "markdown",
        label: "config.term.markdown",
        kind: ConfigKind::KeyValue,
        example: Some("shikiConfig: {...}"),
        options: &[],
        risk: Risk::Safe,
        doc: None,
    },
    ConfigField {
        key: "integrations",
        label: "config.term.integrations",
        kind: ConfigKind::List,
        example: Some("@astrojs/sitemap"),
        options: &[],
        risk: Risk::Safe,
        doc: None,
    },
    ConfigField {
        key: "i18n",
        label: "config.term.i18n",
        kind: ConfigKind::KeyValue,
        example: Some("defaultLocale: zh"),
        options: &[],
        risk: Risk::Safe,
        doc: None,
    },
    ConfigField {
        key: "redirects",
        label: "config.term.redirects",
        kind: ConfigKind::KeyValue,
        example: Some("/old: /new"),
        options: &[],
        risk: Risk::Safe,
        doc: None,
    },
];

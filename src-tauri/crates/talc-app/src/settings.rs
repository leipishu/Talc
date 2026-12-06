//! 本机设置：结构、默认值、逐字段收敛与旧版迁移。
//!
//! 对应 `src/app/settings.ts`。落 DOM 的部分（`dataset`、`matchMedia`）留在界面壳里，
//! 这里只管数据：收坏字段、迁移旧键、合并 patch、把 `system` 解析成三档主题。
//!
//! 收敛原则和 TypeScript 版一致：**一处坏值只回退它自己**，不因为一个字段坏了
//! 就把整份设置丢掉——用户的字号、主题不该被一个不认识的枚举值连坐。

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

pub const VERSION: u32 = 2;
pub const STORAGE_KEY: &str = "talc.settings.v2";
pub const LEGACY_KEY: &str = "talc.settings";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ThemeMode {
    Dark,
    Light,
    Sepia,
    System,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ResolvedTheme {
    Dark,
    Light,
    Sepia,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AccentName {
    Talc,
    Blue,
    Amber,
    Green,
    Violet,
    Rose,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SizeName {
    S,
    M,
    L,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WidthName {
    Narrow,
    Normal,
    Wide,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DefaultView {
    Wysiwyg,
    Hybrid,
    Source,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Density {
    Compact,
    Standard,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Motion {
    System,
    Full,
    Reduced,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceSettings {
    pub theme: ThemeMode,
    pub accent: AccentName,
    pub size: SizeName,
    pub width: WidthName,
    pub paper: bool,
    pub density: Density,
    pub motion: Motion,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditorSettings {
    pub default_view: DefaultView,
    pub line_numbers: bool,
    pub blog_autosave: bool,
    pub autosave_delay_ms: u64,
    pub spellcheck: bool,
    pub tab_size: u8,
    pub close_brackets: bool,
    pub preview_open: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdvancedSettings {
    pub profiling: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub version: u32,
    pub appearance: AppearanceSettings,
    pub editor: EditorSettings,
    pub advanced: AdvancedSettings,
}

impl Default for AppSettings {
    fn default() -> Self {
        AppSettings {
            version: VERSION,
            appearance: AppearanceSettings {
                theme: ThemeMode::Dark,
                accent: AccentName::Talc,
                size: SizeName::M,
                width: WidthName::Normal,
                paper: false,
                density: Density::Standard,
                motion: Motion::System,
            },
            editor: EditorSettings {
                default_view: DefaultView::Wysiwyg,
                line_numbers: true,
                blog_autosave: false,
                autosave_delay_ms: 2000,
                spellcheck: true,
                tab_size: 2,
                close_brackets: true,
                preview_open: true,
            },
            advanced: AdvancedSettings { profiling: false },
        }
    }
}

/// 一次设置改动只带被改的字段，其余保持原值。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SettingsPatch {
    pub appearance: Option<AppearancePatch>,
    pub editor: Option<EditorPatch>,
    pub advanced: Option<AdvancedPatch>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppearancePatch {
    pub theme: Option<ThemeMode>,
    pub accent: Option<AccentName>,
    pub size: Option<SizeName>,
    pub width: Option<WidthName>,
    pub paper: Option<bool>,
    pub density: Option<Density>,
    pub motion: Option<Motion>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EditorPatch {
    pub default_view: Option<DefaultView>,
    pub line_numbers: Option<bool>,
    pub blog_autosave: Option<bool>,
    pub autosave_delay_ms: Option<u64>,
    pub spellcheck: Option<bool>,
    pub tab_size: Option<u8>,
    pub close_brackets: Option<bool>,
    pub preview_open: Option<bool>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AdvancedPatch {
    pub profiling: Option<bool>,
}

const AUTOSAVE_DELAYS: [u64; 3] = [1000, 2000, 5000];
const TAB_SIZES: [u8; 2] = [2, 4];

/// 读 JSON 里的字符串枚举：不认识的值回退，不做猜测。
fn pick<T: DeserializeOwned>(value: Option<&Value>, fallback: T) -> T {
    match value {
        Some(value) => serde_json::from_value(value.clone()).unwrap_or(fallback),
        None => fallback,
    }
}

fn pick_bool(value: Option<&Value>, fallback: bool) -> bool {
    match value {
        Some(Value::Bool(flag)) => *flag,
        _ => fallback,
    }
}

fn pick_autosave(value: Option<&Value>, fallback: u64) -> u64 {
    match value.and_then(Value::as_u64) {
        Some(ms) if AUTOSAVE_DELAYS.contains(&ms) => ms,
        _ => fallback,
    }
}

fn pick_tab_size(value: Option<&Value>, fallback: u8) -> u8 {
    match value.and_then(Value::as_u64) {
        Some(size) if size <= u64::from(u8::MAX) && TAB_SIZES.contains(&(size as u8)) => size as u8,
        _ => fallback,
    }
}

fn object(value: Option<&Value>) -> Map<String, Value> {
    match value {
        Some(Value::Object(map)) => map.clone(),
        _ => Map::new(),
    }
}

fn field<'a>(map: &'a Map<String, Value>, key: &str) -> Option<&'a Value> {
    map.get(key)
}

/// 逐字段收敛：坏字段回默认，不因为一处坏值丢掉整份设置。
pub fn sanitize(raw: &Value) -> AppSettings {
    let defaults = AppSettings::default();
    let root = object(Some(raw));
    let appearance = object(field(&root, "appearance"));
    let editor = object(field(&root, "editor"));
    let advanced = object(field(&root, "advanced"));

    AppSettings {
        version: VERSION,
        appearance: AppearanceSettings {
            theme: pick(field(&appearance, "theme"), defaults.appearance.theme),
            accent: pick(field(&appearance, "accent"), defaults.appearance.accent),
            size: pick(field(&appearance, "size"), defaults.appearance.size),
            width: pick(field(&appearance, "width"), defaults.appearance.width),
            paper: pick_bool(field(&appearance, "paper"), defaults.appearance.paper),
            density: pick(field(&appearance, "density"), defaults.appearance.density),
            motion: pick(field(&appearance, "motion"), defaults.appearance.motion),
        },
        editor: EditorSettings {
            default_view: pick(field(&editor, "defaultView"), defaults.editor.default_view),
            line_numbers: pick_bool(field(&editor, "lineNumbers"), defaults.editor.line_numbers),
            blog_autosave: pick_bool(
                field(&editor, "blogAutosave"),
                defaults.editor.blog_autosave,
            ),
            autosave_delay_ms: pick_autosave(
                field(&editor, "autosaveDelayMs"),
                defaults.editor.autosave_delay_ms,
            ),
            spellcheck: pick_bool(field(&editor, "spellcheck"), defaults.editor.spellcheck),
            tab_size: pick_tab_size(field(&editor, "tabSize"), defaults.editor.tab_size),
            close_brackets: pick_bool(
                field(&editor, "closeBrackets"),
                defaults.editor.close_brackets,
            ),
            preview_open: pick_bool(field(&editor, "previewOpen"), defaults.editor.preview_open),
        },
        advanced: AdvancedSettings {
            profiling: pick_bool(field(&advanced, "profiling"), defaults.advanced.profiling),
        },
    }
}

/// v1 是扁平字段；迁移不删旧 key，便于回退排查。
pub fn migrate_legacy(raw: &Value) -> AppSettings {
    let flat = object(Some(raw));
    let mut root = Map::new();
    let mut appearance = Map::new();
    let mut editor = Map::new();

    for key in ["accent", "size", "width", "paper"] {
        if let Some(value) = flat.get(key) {
            appearance.insert(key.to_string(), value.clone());
        }
    }
    for (from, to) in [
        ("defaultView", "defaultView"),
        ("lineNumbers", "lineNumbers"),
        ("autosave", "blogAutosave"),
    ] {
        if let Some(value) = flat.get(from) {
            editor.insert(to.to_string(), value.clone());
        }
    }
    root.insert("appearance".into(), Value::Object(appearance));
    root.insert("editor".into(), Value::Object(editor));
    sanitize(&Value::Object(root))
}

#[derive(Debug, Clone, PartialEq)]
pub struct Loaded {
    pub settings: AppSettings,
    /// 载荷来自 v1：调用方应把结果写回 v2 键，下次就不用再迁移。
    pub migrated: bool,
}

/// 读设置：新载荷 → v1 迁移 → 默认。损坏的载荷不会阻塞启动。
pub fn load(stored: Option<&str>, legacy: Option<&str>) -> Loaded {
    if let Some(raw) = stored {
        if let Ok(value) = serde_json::from_str::<Value>(raw) {
            return Loaded {
                settings: sanitize(&value),
                migrated: false,
            };
        }
    }
    if let Some(raw) = legacy {
        if let Ok(value) = serde_json::from_str::<Value>(raw) {
            return Loaded {
                settings: migrate_legacy(&value),
                migrated: true,
            };
        }
    }
    Loaded {
        settings: AppSettings::default(),
        migrated: false,
    }
}

impl AppSettings {
    pub fn apply(&self, patch: &SettingsPatch) -> AppSettings {
        let mut next = self.clone();
        next.version = VERSION;
        if let Some(patch) = &patch.appearance {
            let mut appearance = next.appearance;
            if let Some(value) = patch.theme {
                appearance.theme = value;
            }
            if let Some(value) = patch.accent {
                appearance.accent = value;
            }
            if let Some(value) = patch.size {
                appearance.size = value;
            }
            if let Some(value) = patch.width {
                appearance.width = value;
            }
            if let Some(value) = patch.paper {
                appearance.paper = value;
            }
            if let Some(value) = patch.density {
                appearance.density = value;
            }
            if let Some(value) = patch.motion {
                appearance.motion = value;
            }
            next.appearance = appearance;
        }
        if let Some(patch) = &patch.editor {
            let mut editor = next.editor;
            if let Some(value) = patch.default_view {
                editor.default_view = value;
            }
            if let Some(value) = patch.line_numbers {
                editor.line_numbers = value;
            }
            if let Some(value) = patch.blog_autosave {
                editor.blog_autosave = value;
            }
            if let Some(value) = patch.autosave_delay_ms {
                editor.autosave_delay_ms = if AUTOSAVE_DELAYS.contains(&value) {
                    value
                } else {
                    editor.autosave_delay_ms
                };
            }
            if let Some(value) = patch.spellcheck {
                editor.spellcheck = value;
            }
            if let Some(value) = patch.tab_size {
                editor.tab_size = if TAB_SIZES.contains(&value) {
                    value
                } else {
                    editor.tab_size
                };
            }
            if let Some(value) = patch.close_brackets {
                editor.close_brackets = value;
            }
            if let Some(value) = patch.preview_open {
                editor.preview_open = value;
            }
            next.editor = editor;
        }
        if let Some(patch) = &patch.advanced {
            if let Some(value) = patch.profiling {
                next.advanced.profiling = value;
            }
        }
        next
    }
}

/// `system` 只是输入模式，落到界面的必须是三档之一。
pub fn resolve_theme(mode: ThemeMode, system_dark: bool) -> ResolvedTheme {
    match mode {
        ThemeMode::System => {
            if system_dark {
                ResolvedTheme::Dark
            } else {
                ResolvedTheme::Light
            }
        }
        ThemeMode::Dark => ResolvedTheme::Dark,
        ThemeMode::Light => ResolvedTheme::Light,
        ThemeMode::Sepia => ResolvedTheme::Sepia,
    }
}

pub const THEME_ORDER: [ResolvedTheme; 3] = [
    ResolvedTheme::Dark,
    ResolvedTheme::Light,
    ResolvedTheme::Sepia,
];

pub fn cycle_theme(current: ResolvedTheme) -> ResolvedTheme {
    let index = THEME_ORDER
        .iter()
        .position(|theme| *theme == current)
        .unwrap_or(0);
    THEME_ORDER[(index + 1) % THEME_ORDER.len()]
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn sanitize_keeps_good_fields_when_one_field_is_bad() {
        let raw = json!({
            "version": 99,
            "appearance": { "theme": "sepia", "accent": "chartreuse", "paper": true },
            "editor": { "tabSize": 8, "autosaveDelayMs": 300 }
        });
        let settings = sanitize(&raw);

        assert_eq!(settings.version, VERSION);
        assert_eq!(settings.appearance.theme, ThemeMode::Sepia);
        assert_eq!(
            settings.appearance.accent,
            AccentName::Talc,
            "未知枚举回默认"
        );
        assert!(settings.appearance.paper);
        assert_eq!(settings.editor.tab_size, 2, "白名单之外的字号要拒绝");
        assert_eq!(
            settings.editor.autosave_delay_ms, 2000,
            "非白名单延迟回默认"
        );
        assert!(settings.editor.spellcheck, "缺字段用默认值");
    }

    #[test]
    fn sanitize_handles_non_object_payloads() {
        for raw in [json!(null), json!("broken"), json!([1, 2, 3])] {
            assert_eq!(sanitize(&raw), AppSettings::default());
        }
    }

    #[test]
    fn legacy_flat_settings_are_migrated() {
        let raw = json!({
            "accent": "rose",
            "size": "l",
            "width": "wide",
            "paper": true,
            "defaultView": "source",
            "lineNumbers": false,
            "autosave": true
        });
        let settings = migrate_legacy(&raw);

        assert_eq!(settings.appearance.accent, AccentName::Rose);
        assert_eq!(settings.appearance.size, SizeName::L);
        assert_eq!(settings.appearance.width, WidthName::Wide);
        assert!(settings.appearance.paper);
        assert_eq!(settings.editor.default_view, DefaultView::Source);
        assert!(!settings.editor.line_numbers);
        assert!(
            settings.editor.blog_autosave,
            "v1 的 autosave 对应 v2 的 blogAutosave"
        );
        assert_eq!(settings.version, VERSION);
    }

    #[test]
    fn load_falls_back_from_corrupt_storage_to_legacy() {
        let loaded = load(Some("{not json"), Some(r#"{"accent":"blue"}"#));
        assert!(loaded.migrated);
        assert_eq!(loaded.settings.appearance.accent, AccentName::Blue);

        let broken = load(Some("{not json"), Some("also broken"));
        assert!(!broken.migrated);
        assert_eq!(broken.settings, AppSettings::default());

        let fresh = load(None, None);
        assert_eq!(fresh.settings, AppSettings::default());
    }

    #[test]
    fn patch_only_touches_given_fields() {
        let base = AppSettings::default();
        let patch = SettingsPatch {
            appearance: Some(AppearancePatch {
                theme: Some(ThemeMode::Light),
                ..AppearancePatch::default()
            }),
            editor: Some(EditorPatch {
                autosave_delay_ms: Some(5000),
                ..EditorPatch::default()
            }),
            advanced: None,
        };
        let next = base.apply(&patch);

        assert_eq!(next.appearance.theme, ThemeMode::Light);
        assert_eq!(next.appearance.accent, base.appearance.accent);
        assert_eq!(next.editor.autosave_delay_ms, 5000);
        assert_eq!(next.editor.tab_size, base.editor.tab_size);
    }

    #[test]
    fn patch_rejects_values_outside_the_whitelist() {
        let base = AppSettings::default();
        let patch = SettingsPatch {
            appearance: None,
            editor: Some(EditorPatch {
                tab_size: Some(3),
                autosave_delay_ms: Some(42),
                ..EditorPatch::default()
            }),
            advanced: None,
        };
        let next = base.apply(&patch);
        assert_eq!(next.editor.tab_size, base.editor.tab_size);
        assert_eq!(next.editor.autosave_delay_ms, base.editor.autosave_delay_ms);
    }

    #[test]
    fn system_theme_resolves_from_the_os_preference() {
        assert_eq!(resolve_theme(ThemeMode::System, true), ResolvedTheme::Dark);
        assert_eq!(
            resolve_theme(ThemeMode::System, false),
            ResolvedTheme::Light
        );
        assert_eq!(resolve_theme(ThemeMode::Sepia, true), ResolvedTheme::Sepia);
    }

    #[test]
    fn cycle_theme_walks_the_three_resolved_themes() {
        assert_eq!(cycle_theme(ResolvedTheme::Dark), ResolvedTheme::Light);
        assert_eq!(cycle_theme(ResolvedTheme::Light), ResolvedTheme::Sepia);
        assert_eq!(cycle_theme(ResolvedTheme::Sepia), ResolvedTheme::Dark);
    }

    #[test]
    fn roundtrip_serialisation_uses_the_typescript_key_names() {
        let raw = serde_json::to_value(AppSettings::default()).unwrap();
        assert!(raw.get("appearance").is_some());
        assert!(raw["editor"].get("autosaveDelayMs").is_some());
        assert!(raw["editor"].get("defaultView").is_some());
        assert_eq!(raw["appearance"]["theme"], "dark");
    }
}

//! 博客与简单模式的会话：标签、分屏、视图与恢复规则。
//!
//! 对应 `src/app/modes/state.ts` 的非 UI 部分。笔记模式有自己的工作区
//! （见 [`crate::notes_session`]）：迁走之后 `talc.sessions.v3` 里不再写 notes 段，
//! 但旧载荷仍要能读，所以这里保留 `ModeId::Notes` 与"迁移标记置位后写空白段"的规则。
//!
//! 编辑器状态（CM6 的 `EditorState`、视图缓存）留界面层，这里只管可序列化的会话。

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

pub const STORAGE_KEY: &str = "talc.sessions.v3";
pub const LEGACY_KEY: &str = "talc.sessions.v2";
pub const NOTES_MIGRATED_KEY: &str = "talc.notes.migrated.v1";

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ModeId {
    Blog,
    Notes,
    Simple,
}

pub const MODE_IDS: [ModeId; 3] = [ModeId::Blog, ModeId::Notes, ModeId::Simple];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Route {
    Home,
    Blog,
    Notes,
    Simple,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Pane {
    Main,
    Split,
}

/// 与笔记模式共用同一套视图模式：源码 / 混合 / 直观。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ViewMode {
    Wysiwyg,
    Hybrid,
    Source,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SplitPlacement {
    Left,
    Right,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabState {
    pub id: String,
    pub path: Option<String>,
    pub text: String,
    pub saved: String,
    pub dirty: bool,
    pub external: bool,
    pub scroll: f64,
    pub group: Pane,
    /// 干净标签只存了路径：挂载前要补读。
    #[serde(default)]
    pub stale: bool,
}

/// 会话默认值来自设置：新会话继承"默认视图"和"预览默认开合"。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SessionDefaults {
    pub default_view: ViewMode,
    pub preview_open: bool,
}

impl Default for SessionDefaults {
    fn default() -> Self {
        SessionDefaults {
            default_view: ViewMode::Wysiwyg,
            preview_open: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModeSession {
    pub root: Option<String>,
    pub tabs: Vec<TabState>,
    pub pane: Pane,
    pub split_open: bool,
    pub split_tab: String,
    pub split_side: SplitPlacement,
    pub split_size: f64,
    pub active_tab: String,
    pub doc_path: Option<String>,
    pub text: String,
    pub saved: String,
    pub dirty: bool,
    pub view: ViewMode,
    pub tool: String,
    pub panel_open: bool,
    pub aside: String,
    pub aside_open: bool,
    pub reload: u64,
    pub reload_tab: String,
    pub scroll: f64,
    pub preview: f64,
    pub preview_height: f64,
    pub split_preview: f64,
    pub split_preview_height: f64,
    pub preview_open: bool,
    pub split_preview_open: bool,
    pub external: bool,
}

pub type IdGen<'a> = &'a mut dyn FnMut() -> String;

pub fn blank_session(defaults: SessionDefaults) -> ModeSession {
    ModeSession {
        root: None,
        tabs: Vec::new(),
        pane: Pane::Main,
        split_open: false,
        split_tab: String::new(),
        split_side: SplitPlacement::Right,
        split_size: 420.0,
        active_tab: String::new(),
        doc_path: None,
        text: String::new(),
        saved: String::new(),
        dirty: false,
        view: defaults.default_view,
        tool: String::new(),
        panel_open: true,
        aside: String::new(),
        aside_open: true,
        reload: 0,
        reload_tab: String::new(),
        scroll: 0.0,
        preview: 380.0,
        preview_height: 260.0,
        split_preview: 380.0,
        split_preview_height: 260.0,
        preview_open: defaults.preview_open,
        split_preview_open: defaults.preview_open,
        external: false,
    }
}

pub fn make_tab(id: String, path: Option<String>, text: String, group: Pane) -> TabState {
    TabState {
        saved: text.clone(),
        stale: path.is_some() && text.is_empty(),
        dirty: false,
        external: false,
        scroll: 0.0,
        id,
        path,
        text,
        group,
    }
}

fn string_of(value: Option<&Value>) -> Option<String> {
    value.and_then(Value::as_str).map(str::to_string)
}

fn bool_of(value: Option<&Value>, fallback: bool) -> bool {
    value.and_then(Value::as_bool).unwrap_or(fallback)
}

fn number_of(value: Option<&Value>, fallback: f64) -> f64 {
    value.and_then(Value::as_f64).unwrap_or(fallback)
}

fn object_of(value: Option<&Value>) -> Map<String, Value> {
    match value {
        Some(Value::Object(map)) => map.clone(),
        _ => Map::new(),
    }
}

fn sanitize_tab(raw: &Value, ids: IdGen<'_>) -> TabState {
    let item = object_of(Some(raw));
    let text = string_of(item.get("text")).unwrap_or_default();
    let path = string_of(item.get("path")).filter(|path| !path.is_empty());
    let group = match string_of(item.get("group")).as_deref() {
        Some("split") => Pane::Split,
        _ => Pane::Main,
    };
    let id = match string_of(item.get("id")) {
        Some(id) if !id.is_empty() => id,
        _ => ids(),
    };
    // 老会话可能没存 saved：把恢复出来的文本当成已保存版本
    let saved = string_of(item.get("saved")).unwrap_or_else(|| text.clone());
    TabState {
        stale: path.is_some() && text.is_empty(),
        id,
        path,
        text,
        saved,
        dirty: false,
        external: false,
        scroll: number_of(item.get("scroll"), 0.0),
        group,
    }
}

/// 迁移：单文档会话没有 tabs，按当前文档造一个。
fn tabs_from(item: &Map<String, Value>, ids: IdGen<'_>) -> Vec<TabState> {
    if let Some(Value::Array(items)) = item.get("tabs") {
        if !items.is_empty() {
            return items.iter().map(|raw| sanitize_tab(raw, ids)).collect();
        }
    }
    let doc_path = string_of(item.get("docPath")).filter(|path| !path.is_empty());
    let text = string_of(item.get("text")).unwrap_or_default();
    if doc_path.is_some() || !text.is_empty() {
        let id = ids();
        return vec![make_tab(id, doc_path, text, Pane::Main)];
    }
    Vec::new()
}

/// 某一组里"选中的那一篇"：优先用记下来的 id，失效了就取第一项。
fn pick<'a>(tabs: &'a [TabState], group: Pane, id: Option<&str>) -> Option<&'a TabState> {
    let pool: Vec<&TabState> = tabs.iter().filter(|tab| tab.group == group).collect();
    pool.iter()
        .find(|tab| Some(tab.id.as_str()) == id)
        .or_else(|| pool.first())
        .copied()
}

fn view_of(raw: Option<&Value>, fallback: ViewMode) -> ViewMode {
    match raw.and_then(Value::as_str) {
        // 旧版本只有 source / live，live 即现在的所见即所得
        Some("source") => ViewMode::Source,
        Some("hybrid") => ViewMode::Hybrid,
        Some("wysiwyg") | Some("live") => ViewMode::Wysiwyg,
        _ => fallback,
    }
}

pub fn restore_session(raw: &Value, defaults: SessionDefaults, ids: IdGen<'_>) -> ModeSession {
    let item = object_of(Some(raw));
    let mut session = blank_session(defaults);

    session.root = string_of(item.get("root")).filter(|root| !root.is_empty());
    session.view = view_of(item.get("view"), defaults.default_view);
    session.tool = string_of(item.get("tool")).unwrap_or_default();
    session.panel_open = bool_of(item.get("panelOpen"), session.panel_open);
    session.aside = string_of(item.get("aside")).unwrap_or_default();
    session.aside_open = bool_of(item.get("asideOpen"), session.aside_open);
    session.split_side = match string_of(item.get("splitSide")).as_deref() {
        Some("left") => SplitPlacement::Left,
        _ => SplitPlacement::Right,
    };
    session.split_size = number_of(item.get("splitSize"), session.split_size);
    session.reload = number_of(item.get("reload"), 0.0) as u64;
    session.reload_tab = string_of(item.get("reloadTab")).unwrap_or_default();
    session.preview = number_of(item.get("preview"), session.preview);
    session.preview_height = number_of(item.get("previewHeight"), session.preview_height);
    session.split_preview = number_of(item.get("splitPreview"), session.split_preview);
    session.split_preview_height =
        number_of(item.get("splitPreviewHeight"), session.split_preview_height);
    session.preview_open = bool_of(item.get("previewOpen"), session.preview_open);
    session.split_preview_open = bool_of(item.get("splitPreviewOpen"), session.split_preview_open);

    let mut tabs = tabs_from(&item, ids);
    let requested_split = string_of(item.get("splitTab")).unwrap_or_default();

    // 旧数据没有 group：splitTab 指的那一篇归到副栏
    if !requested_split.is_empty() {
        if let Some(tab) = tabs.iter_mut().find(|tab| tab.id == requested_split) {
            tab.group = Pane::Split;
        }
    }

    let active_id = string_of(item.get("activeTab"));
    let active = pick(&tabs, Pane::Main, active_id.as_deref()).cloned();
    let split = pick(&tabs, Pane::Split, Some(&requested_split)).cloned();

    // 没有副栏标签就不该有副栏：空窗格一律不恢复
    session.split_open = split.is_some();
    if !session.split_open {
        for tab in tabs.iter_mut() {
            if tab.group == Pane::Split {
                tab.group = Pane::Main;
            }
        }
    }

    session.tabs = tabs;
    session.active_tab = active
        .as_ref()
        .map(|tab| tab.id.clone())
        .unwrap_or_default();
    session.split_tab = split.as_ref().map(|tab| tab.id.clone()).unwrap_or_default();
    session.pane = if session.split_open && string_of(item.get("pane")).as_deref() == Some("split")
    {
        Pane::Split
    } else {
        Pane::Main
    };

    if let Some(active) = active {
        session.doc_path = active.path;
        session.text = active.text;
        session.saved = active.saved;
        session.scroll = active.scroll;
    }
    session.dirty = false;
    session.external = false;
    session
}

pub fn restore_sessions(
    raw: &Value,
    defaults: SessionDefaults,
    ids: IdGen<'_>,
) -> BTreeMap<ModeId, ModeSession> {
    let root = object_of(Some(raw));
    let mut out = BTreeMap::new();
    for id in MODE_IDS {
        let key = match id {
            ModeId::Blog => "blog",
            ModeId::Notes => "notes",
            ModeId::Simple => "simple",
        };
        let session = match root.get(key) {
            Some(Value::Object(_)) => restore_session(&root[key], defaults, ids),
            _ => blank_session(defaults),
        };
        out.insert(id, session);
    }
    out
}

/// 干净标签不存正文：磁盘才是真相。未保存的标签必须原样留着，否则改动会丢。
pub fn slim_session(session: &ModeSession) -> ModeSession {
    let mut next = session.clone();
    next.text.clear();
    next.saved.clear();
    next.tabs = session
        .tabs
        .iter()
        .map(|tab| {
            let mut tab = tab.clone();
            if tab.dirty {
                tab.stale = false;
            } else {
                tab.text.clear();
                tab.saved.clear();
                tab.stale = tab.path.is_some();
            }
            tab
        })
        .collect();
    next
}

/// 写盘载荷：笔记迁走之后 v3 里不再写 notes 段，但迁移标记没置位时保持原样——
/// 用户可能还没打开过笔记模式，不能先把标签清掉。
pub fn encode_sessions(
    sessions: &BTreeMap<ModeId, ModeSession>,
    defaults: SessionDefaults,
    notes_migrated: bool,
) -> Value {
    let mut out = Map::new();
    for id in MODE_IDS {
        let key = match id {
            ModeId::Blog => "blog",
            ModeId::Notes => "notes",
            ModeId::Simple => "simple",
        };
        let session = sessions
            .get(&id)
            .cloned()
            .unwrap_or_else(|| blank_session(defaults));
        let value = if id == ModeId::Notes && notes_migrated {
            json!(blank_session(defaults))
        } else {
            serde_json::to_value(slim_session(&session)).unwrap_or(Value::Null)
        };
        out.insert(key.into(), value);
    }
    Value::Object(out)
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]
mod tests {
    use super::*;
    use serde_json::json;

    struct Ids(u64);

    impl Ids {
        fn gen(&mut self) -> impl FnMut() -> String + '_ {
            move || {
                self.0 += 1;
                format!("t{}", self.0)
            }
        }
    }

    #[test]
    fn restore_migrates_the_legacy_live_view() {
        let mut ids = Ids(0);
        let session = restore_session(
            &json!({ "view": "live", "tabs": [{ "id": "a", "text": "x" }] }),
            SessionDefaults::default(),
            &mut ids.gen(),
        );
        assert_eq!(session.view, ViewMode::Wysiwyg);
        assert_eq!(session.tabs.len(), 1);
    }

    #[test]
    fn restore_builds_a_tab_from_a_single_document_session() {
        let mut ids = Ids(0);
        let session = restore_session(
            &json!({ "docPath": "/v/a.md", "text": "body" }),
            SessionDefaults::default(),
            &mut ids.gen(),
        );
        assert_eq!(session.tabs.len(), 1, "单文档会话要补出一个标签");
        assert_eq!(session.doc_path.as_deref(), Some("/v/a.md"));
        assert_eq!(session.text, "body");
        assert_eq!(session.saved, "body", "缺 saved 时把恢复文本当成已保存版本");
        assert_eq!(session.active_tab, session.tabs[0].id);
    }

    #[test]
    fn restore_does_not_restore_an_empty_split() {
        let mut ids = Ids(0);
        let session = restore_session(
            &json!({
                "splitOpen": true,
                "splitTab": "",
                "tabs": [{ "id": "a", "text": "x" }]
            }),
            SessionDefaults::default(),
            &mut ids.gen(),
        );
        assert!(!session.split_open, "没有副栏标签就不该有副栏");
        assert_eq!(session.pane, Pane::Main);
        assert_eq!(session.split_tab, "");
    }

    #[test]
    fn restore_assigns_the_recorded_split_tab_to_the_split_pane() {
        let mut ids = Ids(0);
        let session = restore_session(
            &json!({
                "splitOpen": true,
                "splitTab": "b",
                "pane": "split",
                "tabs": [
                    { "id": "a", "text": "A" },
                    { "id": "b", "text": "B" }
                ]
            }),
            SessionDefaults::default(),
            &mut ids.gen(),
        );
        assert!(session.split_open);
        assert_eq!(session.split_tab, "b");
        assert_eq!(session.pane, Pane::Split);
        let split_tab = session.tabs.iter().find(|tab| tab.id == "b").unwrap();
        assert_eq!(split_tab.group, Pane::Split, "旧数据靠 splitTab 补 group");
        assert_eq!(session.active_tab, "a");
    }

    #[test]
    fn restore_falls_back_to_the_first_tab_when_the_active_id_is_gone() {
        let mut ids = Ids(0);
        let session = restore_session(
            &json!({ "activeTab": "ghost", "tabs": [{ "id": "a", "text": "A" }] }),
            SessionDefaults::default(),
            &mut ids.gen(),
        );
        assert_eq!(session.active_tab, "a");
    }

    #[test]
    fn restore_survives_garbage_payloads() {
        let mut ids = Ids(0);
        for raw in [json!(null), json!("nope"), json!([1, 2])] {
            let session = restore_session(&raw, SessionDefaults::default(), &mut ids.gen());
            assert!(session.tabs.is_empty());
            assert_eq!(session.view, ViewMode::Wysiwyg);
        }
    }

    #[test]
    fn restore_sessions_gives_each_mode_its_own_session() {
        let mut ids = Ids(0);
        let sessions = restore_sessions(
            &json!({
                "blog": { "root": "/blog", "tabs": [{ "id": "a", "text": "A" }] },
                "simple": { "root": "/simple" }
            }),
            SessionDefaults::default(),
            &mut ids.gen(),
        );
        assert_eq!(sessions[&ModeId::Blog].root.as_deref(), Some("/blog"));
        assert_eq!(sessions[&ModeId::Simple].root.as_deref(), Some("/simple"));
        assert!(sessions[&ModeId::Notes].tabs.is_empty());
    }

    #[test]
    fn slim_keeps_dirty_text_and_drops_clean_text() {
        let mut session = blank_session(SessionDefaults::default());
        session.text = "projection".into();
        session.saved = "projection".into();
        session.tabs = vec![
            make_tab(
                "clean".into(),
                Some("/v/a.md".into()),
                "clean body".into(),
                Pane::Main,
            ),
            {
                let mut tab = make_tab(
                    "dirty".into(),
                    Some("/v/b.md".into()),
                    "edited".into(),
                    Pane::Main,
                );
                tab.dirty = true;
                tab
            },
        ];

        let slimmed = slim_session(&session);
        assert_eq!(slimmed.text, "");
        assert_eq!(slimmed.tabs[0].text, "", "干净标签的正文不进存储");
        assert!(slimmed.tabs[0].stale);
        assert_eq!(slimmed.tabs[1].text, "edited", "未保存的改动必须留着");
        assert!(!slimmed.tabs[1].stale);
    }

    #[test]
    fn encode_blanks_the_notes_segment_once_migrated() {
        let mut ids = Ids(0);
        let sessions = restore_sessions(
            &json!({
                "blog": { "tabs": [{ "id": "a", "text": "A", "dirty": true }] },
                "notes": { "tabs": [{ "id": "n", "text": "N", "dirty": true }] }
            }),
            SessionDefaults::default(),
            &mut ids.gen(),
        );

        let migrated = encode_sessions(&sessions, SessionDefaults::default(), true);
        assert_eq!(
            migrated["notes"]["tabs"].as_array().map(Vec::len),
            Some(0),
            "迁移后不再写 notes 段"
        );
        assert_eq!(migrated["blog"]["tabs"].as_array().map(Vec::len), Some(1));

        let kept = encode_sessions(&sessions, SessionDefaults::default(), false);
        assert_eq!(
            kept["notes"]["tabs"].as_array().map(Vec::len),
            Some(1),
            "没迁移时原文保留"
        );
    }

    #[test]
    fn session_serialises_with_the_typescript_field_names() {
        let raw = serde_json::to_value(blank_session(SessionDefaults::default())).unwrap();
        assert!(raw.get("splitOpen").is_some());
        assert!(raw.get("activeTab").is_some());
        assert_eq!(raw["splitSide"], "right");
    }
}

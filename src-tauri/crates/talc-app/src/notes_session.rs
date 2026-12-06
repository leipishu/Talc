//! 笔记模式的工作区：布局树 + 标签表 + 面板状态，及其恢复、迁移与瘦身规则。
//!
//! 对应 `src/notes/store/session.ts`（恢复与迁移）与 `src/notes/store/workspace.ts`
//! （瘦身规则）。Solid store 的写入语义（`produce`、克隆整棵树）是渲染层的事，
//! 这里只回答三个问题：**载荷怎么修**、**v3 旧会话怎么迁**、**写盘前怎么瘦**。

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::layout::{create_leaf, LayoutNode};
use crate::mode_session::ViewMode;

pub const WORKSPACE_KEY: &str = "talc.notes.workspace.v1";
pub const LEGACY_KEY: &str = "talc.sessions.v3";
pub const MIGRATED_KEY: &str = "talc.notes.migrated.v1";
pub const VERSION: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RibbonId {
    Files,
    Trash,
    Search,
    Tags,
    Bookmarks,
    Graph,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Cursor {
    pub anchor: usize,
    pub head: usize,
}

/// 一篇打开的笔记。干净标签不存正文：磁盘才是真相，恢复时按需补读。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotesTab {
    pub id: String,
    pub path: Option<String>,
    pub text: String,
    pub saved: String,
    pub dirty: bool,
    /// 有路径却没有正文：挂载前要补读。
    pub stale: bool,
    pub external: bool,
    pub mode: ViewMode,
    pub encoding: String,
    pub scroll: f64,
    pub cursor: Option<Cursor>,
    pub pinned: bool,
    pub last_active: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PanelState {
    pub open: bool,
    pub width: f64,
    pub view: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PreviewState {
    pub open: bool,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotesWorkspace {
    pub version: u32,
    pub vault: Option<String>,
    pub layout: LayoutNode,
    pub tabs: BTreeMap<String, NotesTab>,
    pub active_leaf: String,
    pub left: PanelState,
    pub right: PanelState,
    pub preview: PreviewState,
    pub ribbon: RibbonId,
    pub status_bar: bool,
}

/// 会话存储：生产里是 localStorage，GPUI 里是窗口状态的落盘，测试里是内存。
pub trait SessionStorage {
    fn get(&self, key: &str) -> Option<String>;
    fn set(&mut self, key: &str, value: &str);
}

/// 缺 id 时的兜底：调用方控制前缀与计数，测试才能断言具体值。
pub type IdGen<'a> = &'a mut dyn FnMut(&str) -> String;

pub fn blank_workspace(leaf_id: &str) -> NotesWorkspace {
    NotesWorkspace {
        version: VERSION,
        vault: None,
        layout: LayoutNode::Leaf(create_leaf(leaf_id, Vec::new(), None)),
        tabs: BTreeMap::new(),
        active_leaf: leaf_id.to_string(),
        left: PanelState {
            open: true,
            width: 268.0,
            view: "files".into(),
        },
        right: PanelState {
            open: false,
            width: 300.0,
            view: "backlinks".into(),
        },
        preview: PreviewState {
            open: true,
            width: 380.0,
            height: 260.0,
        },
        ribbon: RibbonId::Files,
        status_bar: true,
    }
}

fn string_of(value: Option<&Value>) -> Option<String> {
    value.and_then(Value::as_str).map(str::to_string)
}

fn number_of(value: Option<&Value>) -> Option<f64> {
    value.and_then(Value::as_f64)
}

fn bool_of(value: Option<&Value>) -> Option<bool> {
    value.and_then(Value::as_bool)
}

fn object_of(value: Option<&Value>) -> Map<String, Value> {
    match value {
        Some(Value::Object(map)) => map.clone(),
        _ => Map::new(),
    }
}

pub fn sanitize_tab(raw: &Value, ids: IdGen<'_>) -> NotesTab {
    let item = object_of(Some(raw));
    let text = string_of(item.get("text")).unwrap_or_default();
    let path = string_of(item.get("path")).filter(|path| !path.is_empty());

    let id = match string_of(item.get("id")) {
        Some(id) if !id.is_empty() => id,
        _ => ids("tab"),
    };

    // 老会话里存的是 `live`（当时只有两档），迁移成"直观"
    let mode = match string_of(item.get("mode")).as_deref() {
        Some("source") => ViewMode::Source,
        Some("hybrid") => ViewMode::Hybrid,
        _ => ViewMode::Wysiwyg,
    };

    let saved = string_of(item.get("saved")).unwrap_or_else(|| text.clone());

    NotesTab {
        stale: path.is_some() && text.is_empty(),
        id,
        path,
        text,
        saved,
        dirty: false,
        external: false,
        mode,
        encoding: string_of(item.get("encoding"))
            .filter(|encoding| !encoding.is_empty())
            .unwrap_or_else(|| "utf-8".into()),
        scroll: number_of(item.get("scroll")).unwrap_or(0.0),
        cursor: parse_cursor(item.get("cursor")),
        pinned: bool_of(item.get("pinned")).unwrap_or(false),
        last_active: number_of(item.get("lastActive")).unwrap_or(0.0) as u64,
    }
}

fn parse_cursor(raw: Option<&Value>) -> Option<Cursor> {
    let item = object_of(raw);
    Some(Cursor {
        anchor: number_of(item.get("anchor"))? as usize,
        head: number_of(item.get("head"))? as usize,
    })
}

fn parse_node(raw: Option<&Value>, ids: IdGen<'_>) -> Option<LayoutNode> {
    let node = object_of(raw);
    match string_of(node.get("kind")).as_deref() {
        Some("leaf") => {
            let tabs: Vec<String> = node
                .get("tabs")
                .and_then(Value::as_array)
                .map(|items| {
                    items
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::to_string)
                        .collect()
                })
                .unwrap_or_default();
            let active = string_of(node.get("active"))
                .filter(|active| tabs.contains(active))
                .or_else(|| tabs.first().cloned());
            let id = string_of(node.get("id")).unwrap_or_else(|| ids("leaf"));
            Some(LayoutNode::Leaf(create_leaf(id, tabs, active)))
        }
        Some("split") => {
            let first = parse_node(node.get("first"), ids)?;
            let second = parse_node(node.get("second"), ids)?;
            let dir = if string_of(node.get("dir")).as_deref() == Some("col") {
                crate::layout::SplitDir::Col
            } else {
                crate::layout::SplitDir::Row
            };
            Some(LayoutNode::Split(crate::layout::SplitNode {
                id: string_of(node.get("id")).unwrap_or_else(|| ids("split")),
                dir,
                ratio: number_of(node.get("ratio")).unwrap_or(0.5),
                first: Box::new(first),
                second: Box::new(second),
            }))
        }
        _ => None,
    }
}

fn parse_tabs(raw: Option<&Value>, ids: IdGen<'_>) -> BTreeMap<String, NotesTab> {
    let mut out = BTreeMap::new();
    let Value::Object(map) = Value::Object(object_of(raw)) else {
        return out;
    };
    for item in map.values() {
        let tab = sanitize_tab(item, ids);
        out.insert(tab.id.clone(), tab);
    }
    out
}

/// 恢复时把"树里有、标签表里没有"的引用清掉，避免渲染出空标签。
fn prune(tabs: &BTreeMap<String, NotesTab>, layout: LayoutNode, ids: IdGen<'_>) -> LayoutNode {
    let cleaned = layout.map_leaves(&|leaf| {
        let kept: Vec<String> = leaf
            .tabs
            .iter()
            .filter(|id| tabs.contains_key(*id))
            .cloned()
            .collect();
        let active = leaf
            .active
            .clone()
            .filter(|active| tabs.contains_key(active))
            .or_else(|| kept.first().cloned());
        create_leaf(leaf.id.clone(), kept, active)
    });
    cleaned.normalize().unwrap_or_else(|| {
        let id = ids("leaf");
        LayoutNode::Leaf(create_leaf(id, Vec::new(), None))
    })
}

/// 把一份（可能残缺的）会话载荷修成可用的工作区。不抛异常：修不好就退回空白。
pub fn restore(raw: &Value, ids: IdGen<'_>) -> NotesWorkspace {
    let root = object_of(Some(raw));
    let mut tabs = parse_tabs(root.get("tabs"), ids);
    let parsed = parse_node(root.get("layout"), ids).unwrap_or_else(|| {
        let id = ids("leaf");
        LayoutNode::Leaf(create_leaf(id, Vec::new(), None))
    });
    let layout = prune(&tabs, parsed, ids);
    let leaves = layout.leaves();

    let requested = string_of(root.get("activeLeaf")).unwrap_or_default();
    let active_leaf = if leaves.iter().any(|leaf| leaf.id == requested) {
        requested
    } else {
        leaves
            .first()
            .map(|leaf| leaf.id.clone())
            .unwrap_or_default()
    };

    // 树里不再引用的标签没有存在的理由：留着只会让会话越来越胖
    let used: std::collections::BTreeSet<String> = leaves
        .iter()
        .flat_map(|leaf| leaf.tabs.iter().cloned())
        .collect();
    tabs.retain(|id, _| used.contains(id));

    let mut workspace = blank_workspace("");
    workspace.vault = string_of(root.get("vault")).filter(|vault| !vault.is_empty());
    workspace.layout = layout;
    workspace.tabs = tabs;
    workspace.active_leaf = active_leaf;
    workspace.left = merge_panel(&workspace.left, root.get("left"));
    workspace.right = merge_panel(&workspace.right, root.get("right"));
    workspace.preview = merge_preview(&workspace.preview, root.get("preview"));
    workspace.ribbon = serde_json::from_value(root.get("ribbon").cloned().unwrap_or(Value::Null))
        .unwrap_or(RibbonId::Files);
    workspace.status_bar = bool_of(root.get("statusBar")).unwrap_or(true);
    workspace
}

fn merge_panel(base: &PanelState, raw: Option<&Value>) -> PanelState {
    let item = object_of(raw);
    PanelState {
        open: bool_of(item.get("open")).unwrap_or(base.open),
        width: number_of(item.get("width")).unwrap_or(base.width),
        view: string_of(item.get("view")).unwrap_or_else(|| base.view.clone()),
    }
}

fn merge_preview(base: &PreviewState, raw: Option<&Value>) -> PreviewState {
    let item = object_of(raw);
    PreviewState {
        open: bool_of(item.get("open")).unwrap_or(base.open),
        width: number_of(item.get("width")).unwrap_or(base.width),
        height: number_of(item.get("height")).unwrap_or(base.height),
    }
}

/// v3 旧会话（博客与笔记共用一套）里只留下笔记那部分。载荷不可用时返回 None。
pub fn migrate_legacy(raw: Option<&Value>, ids: IdGen<'_>) -> Option<NotesWorkspace> {
    let root = object_of(raw);
    let legacy = root.get("notes").cloned().unwrap_or(Value::Null);
    let legacy = object_of(Some(&legacy));
    let items = legacy.get("tabs")?.as_array()?;
    if items.is_empty() {
        return None;
    }

    let mut tabs = BTreeMap::new();
    let mut order = Vec::new();
    for item in items {
        let mut item = object_of(Some(item));
        // 旧版 view 只有 source / live，live 即现在的所见即所得
        if string_of(item.get("mode")).is_none() {
            let mode = if string_of(item.get("view")).as_deref() == Some("source") {
                "source"
            } else {
                "wysiwyg"
            };
            item.insert("mode".into(), Value::String(mode.into()));
        }
        let tab = sanitize_tab(&Value::Object(item), ids);
        order.push(tab.id.clone());
        tabs.insert(tab.id.clone(), tab);
    }

    let leaf_id = ids("leaf");
    let leaf = create_leaf(leaf_id.clone(), order, None);
    let mut workspace = blank_workspace(&leaf_id);
    if let Some(active) = leaf.tabs.first() {
        workspace.layout = LayoutNode::Leaf(create_leaf(
            leaf_id.clone(),
            leaf.tabs.clone(),
            Some(active.clone()),
        ));
    } else {
        workspace.layout = LayoutNode::Leaf(leaf);
    }
    workspace.vault = string_of(legacy.get("root")).filter(|root| !root.is_empty());
    workspace.tabs = tabs;
    Some(workspace)
}

/// 干净标签不存正文：正文序列化进存储会吃穿配额，也会让每次切标签都付一次整份 JSON 的代价。
pub fn slim(workspace: &NotesWorkspace) -> NotesWorkspace {
    let mut next = workspace.clone();
    for tab in next.tabs.values_mut() {
        if !tab.dirty {
            tab.text.clear();
            tab.saved.clear();
            tab.stale = tab.path.is_some();
        } else {
            tab.stale = false;
        }
    }
    next
}

/// 读会话：新载荷 → 旧会话迁移（只迁一次）→ 空白。
///
/// 返回 `(workspace, migrated)`：`migrated` 为真时调用方要写回迁移标记。
pub fn load(storage: &mut dyn SessionStorage, ids: IdGen<'_>) -> (NotesWorkspace, bool) {
    if let Some(raw) = storage.get(WORKSPACE_KEY) {
        if let Ok(value) = serde_json::from_str::<Value>(&raw) {
            return (restore(&value, ids), false);
        }
    }

    if storage.get(MIGRATED_KEY).as_deref() != Some("1") {
        let legacy = storage
            .get(LEGACY_KEY)
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
        if let Some(workspace) = migrate_legacy(legacy.as_ref(), ids) {
            storage.set(MIGRATED_KEY, "1");
            return (workspace, true);
        }
    }

    (blank_workspace(&ids("leaf")), false)
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]
mod tests {
    use super::*;
    use serde_json::json;

    struct Ids {
        prefix: String,
        next: u64,
    }

    impl Ids {
        fn new(prefix: &str) -> Ids {
            Ids {
                prefix: prefix.into(),
                next: 0,
            }
        }

        fn gen(&mut self) -> impl FnMut(&str) -> String + '_ {
            move |kind: &str| {
                self.next += 1;
                format!("{}-{}-{}", self.prefix, kind, self.next)
            }
        }
    }

    struct Memory(Vec<(String, String)>);

    impl SessionStorage for Memory {
        fn get(&self, key: &str) -> Option<String> {
            self.0
                .iter()
                .find(|(stored, _)| stored == key)
                .map(|(_, value)| value.clone())
        }

        fn set(&mut self, key: &str, value: &str) {
            self.0.retain(|(stored, _)| stored != key);
            self.0.push((key.into(), value.into()));
        }
    }

    #[test]
    fn blank_workspace_has_one_leaf_and_expected_panels() {
        let workspace = blank_workspace("leaf-1");
        assert_eq!(workspace.version, VERSION);
        assert_eq!(workspace.leaves_len(), 1);
        assert_eq!(workspace.active_leaf, "leaf-1");
        assert!(workspace.left.open);
        assert!(!workspace.right.open);
        assert!(workspace.status_bar);
    }

    trait LeavesLen {
        fn leaves_len(&self) -> usize;
    }

    impl LeavesLen for NotesWorkspace {
        fn leaves_len(&self) -> usize {
            self.layout.leaves().len()
        }
    }

    #[test]
    fn restore_prunes_dangling_tab_references() {
        let mut ids = Ids::new("x");
        let raw = json!({
            "version": 1,
            "layout": {
                "kind": "leaf",
                "id": "leaf-a",
                "tabs": ["t1", "ghost"],
                "active": "ghost"
            },
            "tabs": {
                "t1": { "id": "t1", "path": "/v/a.md", "text": "", "saved": "" },
                "orphan": { "id": "orphan", "path": "/v/b.md", "text": "b" }
            },
            "activeLeaf": "leaf-a"
        });
        let workspace = restore(&raw, &mut ids.gen());

        let leaf = workspace.layout.find_leaf("leaf-a").unwrap();
        assert_eq!(leaf.tabs, vec!["t1"]);
        assert_eq!(leaf.active.as_deref(), Some("t1"), "失效的 active 要让位");
        assert_eq!(workspace.tabs.len(), 1, "树里没人引用的标签要被丢掉");
        assert!(workspace.tabs.contains_key("t1"));
    }

    #[test]
    fn restore_survives_a_broken_layout_and_unknown_vault() {
        let mut ids = Ids::new("x");
        let raw = json!({ "layout": { "kind": "nonsense" }, "vault": 42, "activeLeaf": "nope" });
        let workspace = restore(&raw, &mut ids.gen());

        assert_eq!(workspace.leaves_len(), 1);
        assert_eq!(workspace.vault, None);
        assert_eq!(workspace.active_leaf, workspace.layout.leaves()[0].id);
    }

    #[test]
    fn restore_marks_path_only_tabs_as_stale_for_lazy_reading() {
        let mut ids = Ids::new("x");
        let raw = json!({
            "layout": { "kind": "leaf", "id": "leaf-a", "tabs": ["t1"], "active": "t1" },
            "tabs": { "t1": { "id": "t1", "path": "/v/a.md", "text": "" } }
        });
        let workspace = restore(&raw, &mut ids.gen());
        let tab = workspace.tabs.get("t1").unwrap();
        assert!(tab.stale, "有路径没正文 = 要补读");
        assert_eq!(tab.encoding, "utf-8");
    }

    #[test]
    fn restore_keeps_active_leaf_when_it_still_exists() {
        let mut ids = Ids::new("x");
        let raw = json!({
            "layout": {
                "kind": "split",
                "id": "s1",
                "dir": "col",
                "ratio": 0.3,
                "first": { "kind": "leaf", "id": "leaf-a", "tabs": [] },
                "second": { "kind": "leaf", "id": "leaf-b", "tabs": [] }
            },
            "activeLeaf": "leaf-b"
        });
        let workspace = restore(&raw, &mut ids.gen());
        assert_eq!(workspace.active_leaf, "leaf-b");
        assert_eq!(workspace.leaves_len(), 2);
        assert!((workspace.layout.split_lines()[0].ratio - 0.3).abs() < f64::EPSILON);
    }

    #[test]
    fn legacy_v3_session_migrates_into_a_single_leaf() {
        let mut ids = Ids::new("x");
        let raw = json!({
            "notes": {
                "root": "/vault",
                "tabs": [
                    { "id": "a", "path": "/vault/a.md", "text": "A", "view": "source" },
                    { "id": "b", "path": "/vault/b.md", "text": "B", "view": "live" }
                ]
            }
        });
        let workspace = migrate_legacy(Some(&raw), &mut ids.gen()).unwrap();

        assert_eq!(workspace.vault.as_deref(), Some("/vault"));
        assert_eq!(workspace.tabs.len(), 2);
        assert_eq!(workspace.tabs.get("a").unwrap().mode, ViewMode::Source);
        assert_eq!(
            workspace.tabs.get("b").unwrap().saved,
            "B",
            "缺 saved 的旧标签把正文当成已保存版本"
        );
        assert_eq!(
            workspace.tabs.get("b").unwrap().mode,
            ViewMode::Wysiwyg,
            "live 要迁移成 wysiwyg"
        );
        assert_eq!(workspace.leaves_len(), 1);
    }

    #[test]
    fn legacy_migration_rejects_payloads_without_notes_tabs() {
        let mut ids = Ids::new("x");
        assert!(
            migrate_legacy(Some(&json!({ "notes": { "tabs": [] } })), &mut ids.gen()).is_none()
        );
        assert!(migrate_legacy(Some(&json!({})), &mut ids.gen()).is_none());
        assert!(migrate_legacy(None, &mut ids.gen()).is_none());
    }

    #[test]
    fn slim_drops_clean_text_but_never_dirty_text() {
        let mut workspace = blank_workspace("leaf-1");
        let clean = sanitize_tab(
            &json!({ "id": "clean", "path": "/v/clean.md", "text": "saved body" }),
            &mut Ids::new("x").gen(),
        );
        let mut dirty = sanitize_tab(
            &json!({ "id": "dirty", "path": "/v/dirty.md", "text": "edited body" }),
            &mut Ids::new("y").gen(),
        );
        dirty.dirty = true;
        workspace.tabs.insert(clean.id.clone(), clean);
        workspace.tabs.insert(dirty.id.clone(), dirty);

        let slimmed = slim(&workspace);
        let clean = slimmed.tabs.get("clean").unwrap();
        let dirty = slimmed.tabs.get("dirty").unwrap();
        assert_eq!(clean.text, "", "干净标签的正文不进存储");
        assert!(clean.stale, "干净但有路径的标签要标成待补读");
        assert_eq!(dirty.text, "edited body", "未保存的改动一个字都不能丢");
        assert!(!dirty.stale);
    }

    #[test]
    fn load_prefers_the_workspace_payload_over_the_legacy_session() {
        let mut ids = Ids::new("x");
        let mut storage = Memory(vec![
            (
                WORKSPACE_KEY.into(),
                json!({
                    "layout": { "kind": "leaf", "id": "leaf-a", "tabs": [] },
                    "activeLeaf": "leaf-a"
                })
                .to_string(),
            ),
            (
                LEGACY_KEY.into(),
                json!({ "notes": { "tabs": [{ "id": "old", "path": "/v/o.md" }] } }).to_string(),
            ),
        ]);
        let (workspace, migrated) = load(&mut storage, &mut ids.gen());
        assert!(!migrated);
        assert!(workspace.tabs.is_empty());
    }

    #[test]
    fn load_migrates_v3_once_and_marks_it() {
        let mut ids = Ids::new("x");
        let mut storage = Memory(vec![(
            LEGACY_KEY.into(),
            json!({ "notes": { "root": "/v", "tabs": [{ "id": "a", "path": "/v/a.md" }] } })
                .to_string(),
        )]);
        let (workspace, migrated) = load(&mut storage, &mut ids.gen());
        assert!(migrated);
        assert_eq!(workspace.tabs.len(), 1);
        assert_eq!(storage.get(MIGRATED_KEY).as_deref(), Some("1"));

        // 第二次：标记已置位，不再迁移，直接给空白工作区
        let (again, migrated) = load(&mut storage, &mut ids.gen());
        assert!(!migrated);
        assert!(again.tabs.is_empty());
    }

    #[test]
    fn load_falls_back_to_blank_when_the_payload_is_corrupt() {
        let mut ids = Ids::new("x");
        let mut storage = Memory(vec![(WORKSPACE_KEY.into(), "{broken".into())]);
        let (workspace, migrated) = load(&mut storage, &mut ids.gen());
        assert!(!migrated);
        assert_eq!(workspace.leaves_len(), 1);
        assert_eq!(workspace.active_leaf, workspace.layout.leaves()[0].id);
    }

    #[test]
    fn workspace_serialises_with_the_typescript_field_names() {
        let workspace = blank_workspace("leaf-1");
        let raw = serde_json::to_value(&workspace).unwrap();
        assert!(raw.get("activeLeaf").is_some());
        assert!(raw.get("statusBar").is_some());
        assert_eq!(raw["ribbon"], "files");
    }
}

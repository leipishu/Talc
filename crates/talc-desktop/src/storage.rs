//! 本机状态落盘：设置、最近打开、笔记工作区各存一份 JSON 字符串。
//!
//! WebView 版用 `localStorage`；GPUI 版没有浏览器存储，改成
//! `%APPDATA%\Talc\ui-state.json`（非 Windows 退到 `$HOME/.config/talc/ui-state.json`）。
//! 键名沿用 `talc.settings.v2` / `talc.recent` / `talc.notes.workspace.v1`，
//! 这样 P3d 之前两个壳读的是同一套命名，迁移期不会丢数据。

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;

use serde_json::Value;
use talc_app::notes_session::SessionStorage;

pub const SETTINGS_KEY: &str = "talc.settings.v2";
pub const RECENT_KEY: &str = "talc.recent";

pub struct JsonStore {
    path: PathBuf,
    values: BTreeMap<String, String>,
    dirty: bool,
}

impl JsonStore {
    pub fn load() -> JsonStore {
        let path = state_path();
        let values = match fs::read_to_string(&path) {
            Ok(raw) => serde_json::from_str::<Value>(&raw)
                .ok()
                .map(|value| match value {
                    Value::Object(map) => map
                        .into_iter()
                        .map(|(key, value)| match value {
                            Value::String(text) => (key, text),
                            other => (key, other.to_string()),
                        })
                        .collect(),
                    _ => BTreeMap::new(),
                })
                .unwrap_or_default(),
            Err(_) => BTreeMap::new(),
        };
        JsonStore {
            path,
            values,
            dirty: false,
        }
    }

    pub fn save(&mut self) {
        if !self.dirty {
            return;
        }
        if let Some(parent) = self.path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let object: serde_json::Map<String, Value> = self
            .values
            .iter()
            .map(|(key, value)| (key.clone(), Value::String(value.clone())))
            .collect();
        if let Ok(text) = serde_json::to_string_pretty(&Value::Object(object)) {
            // 先写临时文件再替换：崩在写盘中间也不会留下半份状态。
            let temp = self.path.with_extension("json.tmp");
            if fs::write(&temp, text).is_ok() {
                let _ = fs::rename(&temp, &self.path);
            }
        }
        self.dirty = false;
    }

    pub fn get(&self, key: &str) -> Option<&str> {
        self.values.get(key).map(String::as_str)
    }

    pub fn put(&mut self, key: &str, value: String) {
        self.values.insert(key.to_string(), value);
        self.dirty = true;
    }
}

impl SessionStorage for JsonStore {
    fn get(&self, key: &str) -> Option<String> {
        self.values.get(key).cloned()
    }

    fn set(&mut self, key: &str, value: &str) {
        self.put(key, value.to_string());
    }
}

fn state_path() -> PathBuf {
    if let Ok(appdata) = std::env::var("APPDATA") {
        return PathBuf::from(appdata).join("Talc").join("ui-state.json");
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home)
            .join(".config")
            .join("talc")
            .join("ui-state.json");
    }
    PathBuf::from("ui-state.json")
}

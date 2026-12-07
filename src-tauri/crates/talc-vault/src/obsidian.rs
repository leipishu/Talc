use serde::Serialize;
use std::fs;
use std::path::Path;
use ts_rs::TS;

use talc_core::{codes, AppError, Result};

/// Obsidian 配置的只读映射。缺字段就是 None，不替用户猜。
#[derive(Debug, Default, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ObsidianProfile {
    pub found: bool,
    pub attachment_dir: Option<String>,
    pub new_note_location: Option<String>,
    pub new_note_dir: Option<String>,
    pub daily_dir: Option<String>,
    pub daily_format: Option<String>,
    pub daily_template: Option<String>,
}

fn read_json(path: &Path) -> Option<serde_json::Value> {
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

fn string_at(value: &serde_json::Value, key: &str) -> Option<String> {
    let raw = value.get(key)?.as_str()?.trim();
    let cleaned = raw
        .strip_prefix("./")
        .unwrap_or(raw)
        .trim_matches(['/', '\\']);
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned.replace('\\', "/"))
    }
}

/// 读取 `.obsidian/app.json` 与 `daily-notes.json`。只读，不创建、不修改。
pub fn probe_obsidian(root: &Path) -> Result<ObsidianProfile> {
    if !root.is_dir() {
        return Err(AppError::new(
            codes::VAULT_NOT_FOUND,
            root.display().to_string(),
        ));
    }
    let folder = root.join(".obsidian");
    if !folder.is_dir() {
        return Ok(ObsidianProfile::default());
    }
    let app = read_json(&folder.join("app.json")).unwrap_or(serde_json::Value::Null);
    let daily = read_json(&folder.join("daily-notes.json")).unwrap_or(serde_json::Value::Null);
    Ok(ObsidianProfile {
        found: true,
        attachment_dir: string_at(&app, "attachmentFolderPath"),
        new_note_location: app
            .get("newFileLocation")
            .and_then(|value| value.as_str())
            .filter(|value| matches!(*value, "root" | "current" | "folder"))
            .map(str::to_string),
        new_note_dir: string_at(&app, "newFileFolderPath"),
        daily_dir: string_at(&daily, "folder"),
        daily_format: daily
            .get("format")
            .and_then(|value| value.as_str())
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string),
        daily_template: string_at(&daily, "template"),
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn sandbox(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("talc-obsidian-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join(".obsidian")).unwrap();
        dir
    }

    #[test]
    fn maps_obsidian_settings_read_only() {
        let dir = sandbox("map");
        fs::write(
            dir.join(".obsidian/app.json"),
            r#"{"attachmentFolderPath":"./files","newFileLocation":"folder","newFileFolderPath":"inbox"}"#,
        )
        .unwrap();
        fs::write(
            dir.join(".obsidian/daily-notes.json"),
            r#"{"folder":"journal","format":"YYYY/MM/DD","template":"Templates/Daily.md"}"#,
        )
        .unwrap();
        let profile = probe_obsidian(&dir).unwrap();
        assert!(profile.found);
        assert_eq!(profile.attachment_dir.as_deref(), Some("files"));
        assert_eq!(profile.new_note_location.as_deref(), Some("folder"));
        assert_eq!(profile.new_note_dir.as_deref(), Some("inbox"));
        assert_eq!(profile.daily_dir.as_deref(), Some("journal"));
        assert_eq!(profile.daily_format.as_deref(), Some("YYYY/MM/DD"));
        assert_eq!(
            profile.daily_template.as_deref(),
            Some("Templates/Daily.md")
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn missing_config_is_not_an_error() {
        let dir = sandbox("empty");
        fs::write(dir.join(".obsidian/app.json"), "{broken").unwrap();
        let profile = probe_obsidian(&dir).unwrap();
        assert!(profile.found);
        assert!(profile.attachment_dir.is_none());
        let _ = fs::remove_dir_all(&dir);
    }
}

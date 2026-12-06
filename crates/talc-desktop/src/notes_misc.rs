//! 笔记模式的次要命令：Ctrl+K 请求、日记、收藏。

use std::time::{SystemTime, UNIX_EPOCH};

use gpui_kit::Context;

use crate::workspace::Workspace;

const BOOKMARKS_KEY: &str = "talc.bookmarks.v1";

impl Workspace {
    pub fn load_bookmarks(&mut self) {
        let Some(raw) = self.store.get(BOOKMARKS_KEY) else {
            return;
        };
        if let Ok(list) = serde_json::from_str::<Vec<String>>(raw) {
            self.bookmarks = list;
        }
    }

    pub fn toggle_bookmark(&mut self, cx: &mut Context<Self>) {
        let Some(root) = self.vault.clone() else {
            return;
        };
        let Some(tab) = self.active_tab() else {
            return;
        };
        let Ok(relative) = tab.path.strip_prefix(&root) else {
            return;
        };
        let relative = relative.to_string_lossy().replace('\\', "/");
        if let Some(index) = self.bookmarks.iter().position(|path| path == &relative) {
            self.bookmarks.remove(index);
        } else {
            self.bookmarks.push(relative);
        }
        self.bookmarks.sort();
        if let Ok(json) = serde_json::to_string(&self.bookmarks) {
            self.store.put(BOOKMARKS_KEY, json);
        }
        cx.notify();
    }

    pub fn open_daily(&mut self, cx: &mut Context<Self>) {
        let Some(root) = self.vault.clone() else {
            return;
        };
        let name = format!("{}.md", today());
        let path = root.join(&name);
        if !path.exists() {
            let content = format!("# {name}\n\n");
            if talc_vault::create_note(&path, &content).is_err() {
                return;
            }
            self.reload_tree();
        }
        self.open_path(&path, cx);
    }

    pub fn bookmarks(&self) -> &[String] {
        &self.bookmarks
    }
}

fn today() -> String {
    let days = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() / 86_400)
        .unwrap_or(0) as i64;
    civil_from_days(days)
}

fn civil_from_days(days: i64) -> String {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}-{m:02}-{d:02}")
}

//! 本机偏好：能力开关、最近打开、按仓库分存的博客配置。
//!
//! 对应 `src/app/capabilities.ts`、`src/app/recent.ts`、`src/app/blogConfig.ts`。
//! 三者都是"小份 JSON + 一个键"的本地持久化，规则很薄但各有各的降级路径：
//! 能力开关缺字段算开、最近列表去重且有上限、博客配置按仓库根分桶。
//! 存储键沿用原样，迁移期间两个壳读的是同一份数据。

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::mode_session::ModeId;

pub const CAPABILITIES_KEY: &str = "talc.capabilities.v1";
pub const RECENT_KEY: &str = "talc.recent";
pub const BLOG_CONFIG_KEY: &str = "talc.blog.config.v1";
pub const RECENT_MAX: usize = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub graph: bool,
    pub templates: bool,
    pub bookmarks: bool,
    pub daily: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Capability {
    Graph,
    Templates,
    Bookmarks,
    Daily,
}

impl Default for Capabilities {
    fn default() -> Self {
        Capabilities {
            graph: true,
            templates: true,
            bookmarks: true,
            daily: true,
        }
    }
}

impl Capabilities {
    /// 缺字段、类型不对、整份载荷坏掉都算"开"：开关是减法，默认全开才符合直觉。
    pub fn sanitize(raw: &Value) -> Capabilities {
        let item = match raw {
            Value::Object(map) => map,
            _ => return Capabilities::default(),
        };
        let enabled = |key: &str| item.get(key).and_then(Value::as_bool) != Some(false);
        Capabilities {
            graph: enabled("graph"),
            templates: enabled("templates"),
            bookmarks: enabled("bookmarks"),
            daily: enabled("daily"),
        }
    }

    pub fn get(&self, capability: Capability) -> bool {
        match capability {
            Capability::Graph => self.graph,
            Capability::Templates => self.templates,
            Capability::Bookmarks => self.bookmarks,
            Capability::Daily => self.daily,
        }
    }

    pub fn set(&mut self, capability: Capability, enabled: bool) {
        match capability {
            Capability::Graph => self.graph = enabled,
            Capability::Templates => self.templates = enabled,
            Capability::Bookmarks => self.bookmarks = enabled,
            Capability::Daily => self.daily = enabled,
        }
    }

    pub fn parse(raw: Option<&str>) -> Capabilities {
        raw.and_then(|raw| serde_json::from_str::<Value>(raw).ok())
            .map(|value| Capabilities::sanitize(&value))
            .unwrap_or_default()
    }
}

/// 每个模式各自的最近打开列表：最新的在前，同一路径不重复。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct RecentFiles(BTreeMap<ModeId, Vec<String>>);

impl RecentFiles {
    pub fn from_json(raw: &Value) -> RecentFiles {
        let mut out = BTreeMap::new();
        let Value::Object(map) = raw else {
            return RecentFiles(out);
        };
        for (key, value) in map {
            let Some(mode) = mode_of(key) else {
                continue;
            };
            let Value::Array(items) = value else {
                continue;
            };
            let paths: Vec<String> = items
                .iter()
                .filter_map(Value::as_str)
                .filter(|path| !path.is_empty())
                .map(str::to_string)
                .collect();
            if !paths.is_empty() {
                out.insert(mode, paths);
            }
        }
        RecentFiles(out)
    }

    pub fn parse(raw: Option<&str>) -> RecentFiles {
        raw.and_then(|raw| serde_json::from_str::<Value>(raw).ok())
            .map(|value| RecentFiles::from_json(&value))
            .unwrap_or_default()
    }

    pub fn recent_for(&self, mode: ModeId) -> &[String] {
        self.0.get(&mode).map(Vec::as_slice).unwrap_or(&[])
    }

    /// 记一次打开：去重后插到最前，超过上限截断。返回是否真的变了（用来省一次写盘）。
    pub fn remember(&mut self, mode: ModeId, path: &str) -> bool {
        if path.is_empty() {
            return false;
        }
        let list = self.0.entry(mode).or_default();
        if list.first().map(String::as_str) == Some(path) {
            return false;
        }
        list.retain(|item| item != path);
        list.insert(0, path.to_string());
        list.truncate(RECENT_MAX);
        true
    }

    /// 上次打开的是哪个模式的哪一篇：按 blog → notes → simple 的顺序看第一条。
    pub fn last_opened(&self) -> Option<(ModeId, String)> {
        [ModeId::Blog, ModeId::Notes, ModeId::Simple]
            .into_iter()
            .find_map(|mode| {
                self.0
                    .get(&mode)
                    .and_then(|list| list.first())
                    .map(|path| (mode, path.clone()))
            })
    }

    pub fn to_json(&self) -> Value {
        let mut out = serde_json::Map::new();
        for (mode, paths) in &self.0 {
            out.insert(mode_key(*mode).into(), serde_json::json!(paths));
        }
        Value::Object(out)
    }
}

fn mode_of(key: &str) -> Option<ModeId> {
    match key {
        "blog" => Some(ModeId::Blog),
        "notes" => Some(ModeId::Notes),
        "simple" => Some(ModeId::Simple),
        _ => None,
    }
}

fn mode_key(mode: ModeId) -> &'static str {
    match mode {
        ModeId::Blog => "blog",
        ModeId::Notes => "notes",
        ModeId::Simple => "simple",
    }
}

/// 博客仓库的本地配置：按仓库根分开存，换仓库跟着换。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlogConfig {
    pub version: u32,
    /// 新文章目录；空串 = 自动探测第一个 content root
    pub article_dir: String,
    /// 新文章默认 `draft: true`
    pub draft: bool,
}

impl Default for BlogConfig {
    fn default() -> Self {
        BlogConfig {
            version: 1,
            article_dir: String::new(),
            draft: true,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BlogConfigPatch {
    pub article_dir: Option<String>,
    pub draft: Option<bool>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct BlogConfigs(BTreeMap<String, BlogConfig>);

impl BlogConfigs {
    pub fn from_json(raw: &Value) -> BlogConfigs {
        let mut out = BTreeMap::new();
        let Value::Object(map) = raw else {
            return BlogConfigs(out);
        };
        for (root, value) in map {
            let item = match value {
                Value::Object(item) => item,
                _ => continue,
            };
            out.insert(
                root.clone(),
                BlogConfig {
                    version: 1,
                    article_dir: item
                        .get("articleDir")
                        .and_then(Value::as_str)
                        .unwrap_or_default()
                        .to_string(),
                    draft: item.get("draft").and_then(Value::as_bool) != Some(false),
                },
            );
        }
        BlogConfigs(out)
    }

    pub fn parse(raw: Option<&str>) -> BlogConfigs {
        raw.and_then(|raw| serde_json::from_str::<Value>(raw).ok())
            .map(|value| BlogConfigs::from_json(&value))
            .unwrap_or_default()
    }

    pub fn get(&self, root: &str) -> BlogConfig {
        self.0.get(root).cloned().unwrap_or_default()
    }

    pub fn update(&mut self, root: &str, patch: &BlogConfigPatch) -> bool {
        if root.is_empty() {
            return false;
        }
        let mut next = self.get(root);
        if let Some(article_dir) = &patch.article_dir {
            next.article_dir = article_dir.clone();
        }
        if let Some(draft) = patch.draft {
            next.draft = draft;
        }
        next.version = 1;
        self.0.insert(root.to_string(), next);
        true
    }

    pub fn to_json(&self) -> Value {
        serde_json::to_value(self).unwrap_or(Value::Null)
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn capabilities_default_to_on_and_treat_missing_keys_as_on() {
        let parsed = Capabilities::parse(Some(r#"{"graph":false,"draft":true}"#));
        assert!(!parsed.graph);
        assert!(parsed.templates, "缺字段按开处理");
        assert!(parsed.daily, "无关字段不影响");
    }

    #[test]
    fn capabilities_fall_back_when_payload_is_broken() {
        assert_eq!(
            Capabilities::parse(Some("{broken")),
            Capabilities::default()
        );
        assert_eq!(Capabilities::parse(None), Capabilities::default());
        assert_eq!(
            Capabilities::sanitize(&json!([1, 2, 3])),
            Capabilities::default()
        );
    }

    #[test]
    fn capability_toggle_roundtrips_through_serialisation() {
        let mut caps = Capabilities::default();
        caps.set(Capability::Templates, false);
        caps.set(Capability::Daily, false);
        assert!(!caps.get(Capability::Templates));
        assert!(!caps.get(Capability::Daily));

        let raw = serde_json::to_value(caps).unwrap();
        assert_eq!(Capabilities::sanitize(&raw), caps);
    }

    #[test]
    fn recent_keeps_newest_first_and_deduplicates() {
        let mut recent = RecentFiles::default();
        assert!(recent.remember(ModeId::Notes, "/v/a.md"));
        assert!(recent.remember(ModeId::Notes, "/v/b.md"));
        assert_eq!(recent.recent_for(ModeId::Notes), ["/v/b.md", "/v/a.md"]);

        assert!(recent.remember(ModeId::Notes, "/v/a.md"));
        assert_eq!(
            recent.recent_for(ModeId::Notes),
            ["/v/a.md", "/v/b.md"],
            "重复打开要提到最前而不是重复出现"
        );
        assert!(
            !recent.remember(ModeId::Notes, "/v/a.md"),
            "已在最前不必重写"
        );
    }

    #[test]
    fn recent_is_capped_and_scoped_per_mode() {
        let mut recent = RecentFiles::default();
        for index in 0..8 {
            recent.remember(ModeId::Blog, &format!("/v/{index}.md"));
        }
        assert_eq!(recent.recent_for(ModeId::Blog).len(), RECENT_MAX);
        assert_eq!(recent.recent_for(ModeId::Blog)[0], "/v/7.md");
        assert!(
            recent.recent_for(ModeId::Notes).is_empty(),
            "模式之间不共享"
        );
    }

    #[test]
    fn recent_ignores_empty_paths_and_bad_payloads() {
        let mut recent = RecentFiles::default();
        assert!(!recent.remember(ModeId::Simple, ""));
        assert_eq!(RecentFiles::parse(Some("{oops")), RecentFiles::default());
        assert_eq!(
            RecentFiles::from_json(&json!({ "notes": "not an array" })),
            RecentFiles::default()
        );
    }

    #[test]
    fn last_opened_prefers_blog_then_notes_then_simple() {
        let mut recent = RecentFiles::default();
        recent.remember(ModeId::Simple, "/s.md");
        recent.remember(ModeId::Notes, "/n.md");
        assert_eq!(recent.last_opened(), Some((ModeId::Notes, "/n.md".into())));
        recent.remember(ModeId::Blog, "/b.md");
        assert_eq!(recent.last_opened(), Some((ModeId::Blog, "/b.md".into())));
    }

    #[test]
    fn blog_config_is_bucketed_by_repository_root() {
        let mut configs = BlogConfigs::default();
        assert_eq!(configs.get("/repo-a"), BlogConfig::default());

        assert!(configs.update(
            "/repo-a",
            &BlogConfigPatch {
                article_dir: Some("content/posts".into()),
                draft: None,
            }
        ));
        assert_eq!(configs.get("/repo-a").article_dir, "content/posts");
        assert!(configs.get("/repo-a").draft, "没改的字段保持默认");
        assert_eq!(configs.get("/repo-b"), BlogConfig::default());
    }

    #[test]
    fn blog_config_sanitizes_partial_entries() {
        let configs = BlogConfigs::from_json(&json!({
            "/repo": { "articleDir": 7, "draft": false },
            "/other": 42
        }));
        assert_eq!(configs.get("/repo").article_dir, "");
        assert!(!configs.get("/repo").draft);
        assert_eq!(
            configs.get("/other"),
            BlogConfig::default(),
            "坏条目整条跳过"
        );
    }

    #[test]
    fn blog_config_ignores_updates_without_a_root() {
        let mut configs = BlogConfigs::default();
        assert!(!configs.update("", &BlogConfigPatch::default()));
    }
}

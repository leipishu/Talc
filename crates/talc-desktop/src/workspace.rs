//! 笔记工作区的界面状态：库、文件树、标签、布局、最近打开。
//!
//! 规则尽量复用 P2 的 `talc-app`（布局树、最近列表、排名），这里只做装配与 I/O：
//! 文件树与正文读盘走 `talc-vault`，状态持久化走 [`JsonStore`]。

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::time::Instant;

use gpui_kit::component::input::{EditorState, InputState};
use gpui_kit::{AppContext, Context, Entity, Window};
use talc_app::palette::{NoteBrief, initial_notes, rank_notes};
use talc_app::prefs::{
    BLOG_CONFIG_KEY, BlogConfig, BlogConfigPatch, BlogConfigs, CAPABILITIES_KEY, Capabilities,
    Capability, RecentFiles,
};
use talc_app::settings::ThemeMode;
use talc_app::settings::{self, AppSettings, SettingsPatch};
use talc_vault::NodeKind;

use crate::storage::{JsonStore, RECENT_KEY, SETTINGS_KEY};
use crate::theme::{FONT_UI, Theme};

pub enum ReadMode {
    Read,
    Hybrid,
    Source,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SettingsTab {
    Appearance,
    Editor,
    Notes,
    Blog,
    Capabilities,
    Advanced,
    About,
}

impl SettingsTab {
    pub const ALL: [SettingsTab; 7] = [
        SettingsTab::Appearance,
        SettingsTab::Editor,
        SettingsTab::Notes,
        SettingsTab::Blog,
        SettingsTab::Capabilities,
        SettingsTab::Advanced,
        SettingsTab::About,
    ];

    pub fn label(self) -> &'static str {
        match self {
            SettingsTab::Appearance => "外观",
            SettingsTab::Editor => "编辑器",
            SettingsTab::Notes => "笔记",
            SettingsTab::Blog => "博客",
            SettingsTab::Capabilities => "能力",
            SettingsTab::Advanced => "高级",
            SettingsTab::About => "关于",
        }
    }

    pub fn icon(self) -> &'static str {
        match self {
            SettingsTab::Appearance => "IconPen",
            SettingsTab::Editor => "IconCode",
            SettingsTab::Notes => "IconNote",
            SettingsTab::Blog => "IconGlobe",
            SettingsTab::Capabilities => "IconTask",
            SettingsTab::Advanced => "IconGear",
            SettingsTab::About => "IconHome",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GitTab {
    Changes,
    History,
}

/// 一次 Git 状态快照：分支、领先落后、变更、最近提交。
#[derive(Debug, Clone, Default)]
pub struct GitSnapshot {
    pub branch: String,
    pub ahead: u32,
    pub behind: u32,
    /// (porcelain code, path)
    pub changes: Vec<(String, String)>,
    /// (short hash, date, subject)
    pub commits: Vec<(String, String, String)>,
}

/// 图谱里的一个节点（已算好环形布局坐标）。
#[derive(Debug, Clone)]
pub struct GraphNodeView {
    pub id: String,
    pub label: String,
    pub degree: usize,
    pub resolved: bool,
    /// 0..1 的相对坐标
    pub x: f32,
    pub y: f32,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum SideView {
    Files,
    Search,
    Tags,
    Bookmarks,
    Trash,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum AsideTab {
    Backlinks,
    Outgoing,
    Outline,
    Props,
}

pub struct OpenTab {
    pub path: PathBuf,
    pub title: String,
    pub text: String,
    pub mode: ReadMode,
    pub dirty: bool,
}

#[derive(Debug, Clone)]
pub struct FileNode {
    pub name: String,
    pub path: PathBuf,
    pub is_dir: bool,
    pub depth: usize,
}

pub struct Workspace {
    pub theme: Theme,
    pub store: JsonStore,
    pub vault: Option<PathBuf>,
    pub nodes: Vec<FileNode>,
    pub collapsed: BTreeSet<PathBuf>,
    pub tabs: Vec<OpenTab>,
    pub active: usize,
    pub sidebar_width: f32,
    pub side_open: bool,
    pub side_view: SideView,
    pub aside_open: bool,
    pub aside_tab: AsideTab,
    pub tags: Vec<(String, usize)>,
    pub trash: Vec<talc_vault::TrashEntry>,
    pub backlinks: Vec<(String, String, usize)>,
    pub outgoing: Vec<(String, bool, usize)>,
    pub outline: Vec<(u8, String)>,

    pub home_requested: bool,
    pub menu_request: bool,
    pub recent: RecentFiles,
    pub notice: Option<String>,
    pub quick_open: bool,
    pub quick_open_items: Vec<FileNode>,
    editor: Option<Entity<EditorState>>,
    editor_tab: Option<usize>,
    editor_sub: Option<gpui_kit::Subscription>,
    pub palette_input: Option<Entity<InputState>>,
    palette_sub: Option<gpui_kit::Subscription>,
    pub settings: AppSettings,
    pub capabilities: Capabilities,
    pub blog: BlogConfig,
    blog_configs: BlogConfigs,
    pub settings_open: bool,
    pub settings_tab: SettingsTab,
    system_dark: bool,
    pub git_panel_open: bool,
    pub git_tab: GitTab,
    pub git: Option<GitSnapshot>,
    pub git_error: Option<String>,
    pub snapshots_open: bool,
    pub snapshots: Vec<talc_vault::Snapshot>,
    pub snapshot_preview: Option<String>,
    pub snapshot_error: Option<String>,
    pub snapshot_selected: Option<u64>,
    pub search_open: bool,
    pub search_input: Option<Entity<InputState>>,
    search_sub: Option<gpui_kit::Subscription>,
    pub search_results: Vec<(String, usize, String)>,
    pub search_total: usize,
    pub search_error: Option<String>,
    pub replace_input: Option<Entity<InputState>>,
    pub replace_message: Option<String>,
    pub graph_open: bool,
    pub graph_nodes: Vec<GraphNodeView>,
    pub graph_error: Option<String>,
    pub graph_edges: usize,
    pub graph_links: Vec<(usize, usize)>,
    pub attachments_open: bool,
    pub attachments: Vec<(String, String)>,
    pub attachments_error: Option<String>,
    index: Option<talc_index::Index>,
    pub focus: Option<gpui_kit::FocusHandle>,
    pub new_note_open: bool,
    pub new_note_input: Option<Entity<InputState>>,
    pub new_templates: Vec<(String, String)>,
    pub new_template_selected: Option<usize>,
    pub new_note_error: Option<String>,
    pub help_open: bool,
    pub external_notice: Option<String>,
    pub external_path: Option<PathBuf>,
    stamps: BTreeMap<PathBuf, (u64, u64)>,
    last_saved: Instant,
}

impl Workspace {
    pub fn new() -> Workspace {
        let mut store = JsonStore::load();

        let loaded = settings::load(store.get(SETTINGS_KEY), store.get(settings::LEGACY_KEY));
        if loaded.migrated
            && let Ok(text) = serde_json::to_string(&loaded.settings)
        {
            store.put(SETTINGS_KEY, text);
        }
        let mut preferences = loaded.settings;

        // 截图与视觉对比用：TALC_THEME=dark|light|sepia 覆盖启动主题。
        if let Some(mode) =
            std::env::var("TALC_THEME")
                .ok()
                .and_then(|value| match value.as_str() {
                    "dark" => Some(settings::ThemeMode::Dark),
                    "light" => Some(settings::ThemeMode::Light),
                    "sepia" => Some(settings::ThemeMode::Sepia),
                    _ => None,
                })
        {
            preferences.appearance.theme = mode;
        }

        let recent = RecentFiles::parse(store.get(RECENT_KEY));
        let capabilities = Capabilities::parse(store.get(CAPABILITIES_KEY));
        let blog_configs = BlogConfigs::parse(store.get(BLOG_CONFIG_KEY));

        // 笔记工作区：复用 P2 的恢复规则，从里面取上次的库根。
        let mut counter = 0u64;
        let (notes_workspace, _) = {
            let mut next = |prefix: &str| {
                counter += 1;
                format!("{prefix}-{counter}")
            };
            talc_app::notes_session::load(&mut store, &mut next)
        };

        let vault = std::env::var("TALC_VAULT")
            .ok()
            .map(PathBuf::from)
            .filter(|path| path.is_dir())
            .or_else(|| notes_workspace.vault.clone().map(PathBuf::from));

        let theme = Theme::new(
            settings::resolve_theme(preferences.appearance.theme, false),
            preferences.appearance.accent,
            preferences.appearance.size,
            preferences.appearance.width,
        );

        let mut workspace = Workspace {
            theme,
            store,
            vault: None,
            nodes: Vec::new(),
            collapsed: BTreeSet::new(),
            tabs: Vec::new(),
            active: 0,
            sidebar_width: 268.0,
            side_open: true,
            side_view: SideView::Files,
            aside_open: false,
            aside_tab: AsideTab::Backlinks,
            tags: Vec::new(),
            trash: Vec::new(),
            backlinks: Vec::new(),
            outgoing: Vec::new(),
            outline: Vec::new(),

            home_requested: false,
            menu_request: false,
            recent,
            notice: None,
            quick_open: false,
            quick_open_items: Vec::new(),
            editor: None,
            editor_tab: None,
            editor_sub: None,
            palette_input: None,
            palette_sub: None,
            settings: preferences.clone(),
            capabilities,
            blog: BlogConfig::default(),
            blog_configs,
            settings_open: false,
            settings_tab: SettingsTab::Appearance,
            system_dark: true,
            git_panel_open: false,
            git_tab: GitTab::Changes,
            git: None,
            git_error: None,
            snapshots_open: false,
            snapshots: Vec::new(),
            snapshot_preview: None,
            snapshot_error: None,
            snapshot_selected: None,
            search_open: false,
            search_input: None,
            search_sub: None,
            search_results: Vec::new(),
            search_total: 0,
            search_error: None,
            replace_input: None,
            replace_message: None,
            graph_open: false,
            graph_nodes: Vec::new(),
            graph_error: None,
            graph_edges: 0,
            graph_links: Vec::new(),
            attachments_open: false,
            attachments: Vec::new(),
            attachments_error: None,
            index: None,
            focus: None,
            new_note_open: false,
            new_note_input: None,
            new_templates: Vec::new(),
            new_template_selected: None,
            new_note_error: None,
            help_open: false,
            external_notice: None,
            external_path: None,
            stamps: BTreeMap::new(),
            last_saved: Instant::now(),
        };

        if let Some(root) = vault {
            workspace.set_vault(root);
        }
        workspace
    }

    pub fn set_vault(&mut self, root: PathBuf) {
        self.vault = Some(root.clone());
        self.collapsed.clear();
        self.reload_tree();
        self.recompute_palette("");
        // 记进最近列表的第一格，重启后还能回到同一个库。
        let path = root.to_string_lossy().to_string();
        if self
            .recent
            .remember(talc_app::mode_session::ModeId::Notes, &path)
        {
            let json = self.recent.to_json().to_string();
            self.store.put(RECENT_KEY, json);
            self.store.save();
        }
    }

    pub fn reload_tree(&mut self) {
        let Some(root) = self.vault.clone() else {
            self.nodes.clear();
            return;
        };
        self.nodes = match talc_vault::list_tree(&root, 6) {
            Ok(nodes) => nodes
                .into_iter()
                .map(|node| FileNode {
                    name: node.name,
                    path: PathBuf::from(node.path),
                    is_dir: matches!(node.kind, NodeKind::Dir),
                    depth: node.depth,
                })
                .collect(),
            Err(error) => {
                self.notice = Some(format!("无法读取库：{error:?}"));
                Vec::new()
            }
        };
        self.visible_nodes();
    }

    /// 折叠目录之后仍应可见的行：目录折叠即跳过它整棵子树。
    pub fn visible_nodes(&self) -> Vec<FileNode> {
        let mut out = Vec::new();
        let mut skip_depth: Option<usize> = None;
        for node in &self.nodes {
            if let Some(depth) = skip_depth {
                if node.depth > depth {
                    continue;
                }
                skip_depth = None;
            }
            out.push(node.clone());
            if node.is_dir && self.collapsed.contains(&node.path) {
                skip_depth = Some(node.depth);
            }
        }
        out
    }

    pub fn toggle_dir(&mut self, path: &Path, cx: &mut Context<Workspace>) {
        if !self.collapsed.remove(path) {
            self.collapsed.insert(path.to_path_buf());
        }
        cx.notify();
    }

    pub fn open_path(&mut self, path: &Path, cx: &mut Context<Workspace>) {
        if let Some(index) = self.tabs.iter().position(|tab| tab.path == path) {
            self.active = index;
            cx.notify();
            return;
        }
        let text = match talc_vault::read_text(path) {
            Ok(text) => text,
            Err(error) => {
                self.notice = Some(format!("无法打开文件：{error:?}"));
                cx.notify();
                return;
            }
        };
        let title = path
            .file_name()
            .map(|name| name.to_string_lossy().to_string())
            .unwrap_or_else(|| path.to_string_lossy().to_string());

        if let Ok(stamp) = talc_vault::stamp(path) {
            self.stamps
                .insert(path.to_path_buf(), (stamp.mtime, stamp.size));
        }

        self.tabs.push(OpenTab {
            path: path.to_path_buf(),
            title,
            text,
            dirty: false,
            mode: match std::env::var("TALC_MODE").ok().as_deref() {
                Some("source") => ReadMode::Source,
                Some("hybrid") => ReadMode::Hybrid,
                _ if std::env::var("TALC_SOURCE").is_ok() => ReadMode::Source,
                _ => ReadMode::Read,
            },
        });
        self.active = self.tabs.len() - 1;

        if self.recent.remember(
            talc_app::mode_session::ModeId::Notes,
            &path.to_string_lossy(),
        ) {
            self.persist();
        }
        cx.notify();
    }

    pub fn close_tab(&mut self, index: usize, cx: &mut Context<Workspace>) {
        self.save_editor(cx);
        if index >= self.tabs.len() {
            return;
        }
        self.tabs.remove(index);
        if self.active >= self.tabs.len() {
            self.active = self.tabs.len().saturating_sub(1);
        }
        cx.notify();
    }

    pub fn activate(&mut self, index: usize, cx: &mut Context<Workspace>) {
        self.save_editor(cx);
        if index < self.tabs.len() {
            self.active = index;
            self.check_external(cx);
            self.refresh_links();
            self.refresh_outline();
            cx.notify();
        }
    }

    pub fn request_menu(&mut self, cx: &mut Context<Self>) {
        self.menu_request = true;
        cx.notify();
    }

    pub fn request_home(&mut self, cx: &mut Context<Self>) {
        self.home_requested = true;
        cx.notify();
    }

    pub fn open_help(&mut self, cx: &mut Context<Self>) {
        self.help_open = true;
        cx.notify();
    }

    pub fn close_help(&mut self, cx: &mut Context<Self>) {
        self.help_open = false;
        cx.notify();
    }

    /// 检查当前标签有没有被外部改动：干净标签直接重载，脏标签给提示。
    pub fn check_external(&mut self, cx: &mut Context<Self>) {
        let active = self.active;
        let Some(tab) = self.tabs.get(active) else {
            return;
        };
        let path = tab.path.clone();
        let Some(&(mtime, size)) = self.stamps.get(&path) else {
            return;
        };

        let Ok(stamp) = talc_vault::stamp(&path) else {
            return;
        };
        if stamp.mtime == mtime && stamp.size == size {
            self.external_notice = None;
            self.external_path = None;
            return;
        }

        if tab.dirty {
            self.external_notice = Some(format!("{} 已被外部修改，保存会覆盖磁盘版本", tab.title));
            self.external_path = Some(path);
        } else if let Ok(text) = talc_vault::read_text(&path) {
            if let Some(tab) = self.tabs.get_mut(active) {
                tab.text = text.clone();
            }
            self.stamps.insert(path.clone(), (stamp.mtime, stamp.size));
            self.external_notice = Some("已重新加载外部修改".into());
            self.external_path = None;
            self.editor = None;
            self.editor_tab = None;
            self.editor_sub = None;
        }
        cx.notify();
    }

    pub fn reload_external(&mut self, cx: &mut Context<Self>) {
        let Some(path) = self.external_path.clone() else {
            return;
        };
        if let Ok(text) = talc_vault::read_text(&path) {
            if let Some(tab) = self.tabs.iter_mut().find(|tab| tab.path == path) {
                tab.text = text.clone();
                tab.dirty = false;
            }
            if let Ok(stamp) = talc_vault::stamp(&path) {
                self.stamps.insert(path, (stamp.mtime, stamp.size));
            }
            self.editor = None;
            self.editor_tab = None;
            self.editor_sub = None;
        }
        self.external_notice = None;
        self.external_path = None;
        cx.notify();
    }

    pub fn dismiss_notice(&mut self, cx: &mut Context<Self>) {
        self.external_notice = None;
        cx.notify();
    }

    /// 当前标签的编辑器实体：切标签时按需重建，保留各自的光标与撤销栈入口。
    pub fn editor_for(
        &mut self,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Entity<EditorState> {
        let active = self.active;
        if self.editor_tab == Some(active)
            && let Some(editor) = &self.editor
        {
            return editor.clone();
        }
        let text = self
            .active_tab()
            .map(|tab| tab.text.clone())
            .unwrap_or_default();
        let editor = cx.new(|cx| EditorState::new(window, cx).default_value(text));
        self.editor_sub = Some(cx.observe(&editor, |this, _, cx| this.on_editor_change(cx)));
        self.editor = Some(editor.clone());
        self.editor_tab = Some(active);
        editor
    }

    /// 组件库有自己的一套主题全局变量：把 `theme.rs` 的令牌同步过去，
    /// 否则 Input / Editor / 菜单等控件会用组件库默认的浅色主题。
    pub fn sync_component_theme(&self, cx: &mut Context<Self>) {
        crate::theme::sync_component_theme(&self.theme, cx);
    }

    /// 编辑器内容变化：打脏标记，并按 800ms 的节奏落盘（与设置的自动保存同一档）。
    fn on_editor_change(&mut self, cx: &mut Context<Self>) {
        let (Some(editor), Some(index)) = (self.editor.clone(), self.editor_tab) else {
            return;
        };
        let text = editor.read(cx).value().to_string();
        let Some(tab) = self.tabs.get_mut(index) else {
            return;
        };
        if tab.text == text {
            return;
        }
        tab.text = text;
        tab.dirty = true;
        if self.last_saved.elapsed().as_millis() >= 800 {
            self.save_editor(cx);
        }
        cx.notify();
    }

    /// 把编辑器正文写回标签并落盘。切标签、关标签、切模式之前调用。
    pub fn save_editor(&mut self, cx: &mut Context<Self>) {
        let (Some(editor), Some(index)) = (self.editor.clone(), self.editor_tab) else {
            return;
        };
        let text = editor.read(cx).value().to_string();
        if let Some(tab) = self.tabs.get_mut(index)
            && tab.text != text
        {
            tab.text = text.clone();
            tab.dirty = false;
            let _ = talc_vault::write_text(&tab.path, &text);
            self.last_saved = Instant::now();
        }
    }

    pub fn toggle_mode(&mut self, cx: &mut Context<Workspace>) {
        if let Some(tab) = self.tabs.get_mut(self.active) {
            tab.mode = match tab.mode {
                ReadMode::Read => ReadMode::Hybrid,
                ReadMode::Hybrid => ReadMode::Source,
                ReadMode::Source => ReadMode::Read,
            };
        }
        cx.notify();
    }

    pub fn active_tab(&self) -> Option<&OpenTab> {
        self.tabs.get(self.active)
    }

    /// 打开快速切换：首次打开时建一个搜索输入框，之后复用。
    pub fn quick_open(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.quick_open = true;
        if self.palette_input.is_none() {
            let input = cx.new(|cx| InputState::new(window, cx).placeholder("搜索文件…"));
            self.palette_sub = Some(cx.observe(&input, |this, _, cx| this.refresh_palette(cx)));
            self.palette_input = Some(input);
        }
        self.refresh_palette(cx);
    }

    pub fn close_quick_open(&mut self) {
        self.quick_open = false;
    }

    fn refresh_palette(&mut self, cx: &mut Context<Self>) {
        let query = self
            .palette_input
            .as_ref()
            .map(|input| input.read(cx).value().to_string())
            .unwrap_or_default();
        self.recompute_palette(&query);
        cx.notify();
    }

    fn recompute_palette(&mut self, query: &str) {
        let order: Vec<String> = self
            .recent
            .recent_for(talc_app::mode_session::ModeId::Notes)
            .iter()
            .filter(|path| path.ends_with(".md"))
            .cloned()
            .collect();
        let files: Vec<&FileNode> = self.nodes.iter().filter(|node| !node.is_dir).collect();
        let briefs: Vec<NoteBrief> = files
            .iter()
            .map(|node| NoteBrief {
                path: node.path.to_string_lossy().to_string(),
                title: node.name.clone(),
                aliases: Vec::new(),
                tags: Vec::new(),
            })
            .collect();
        let picked = if query.trim().is_empty() {
            initial_notes(&briefs, &order)
        } else {
            rank_notes(&briefs, query)
        };
        self.quick_open_items = picked
            .into_iter()
            .filter_map(|index| files.get(index).map(|node| (*node).clone()))
            .collect();
    }

    pub fn set_theme_mode(&mut self, mode: talc_app::settings::ResolvedTheme) {
        self.theme = Theme::new(
            mode,
            self.theme.accent_name,
            self.theme.size,
            self.theme.width,
        );
        self.settings.appearance.theme = match mode {
            talc_app::settings::ResolvedTheme::Dark => ThemeMode::Dark,
            talc_app::settings::ResolvedTheme::Light => ThemeMode::Light,
            talc_app::settings::ResolvedTheme::Sepia => ThemeMode::Sepia,
        };
        if let Ok(text) = serde_json::to_string(&self.settings) {
            self.store.put(SETTINGS_KEY, text);
            self.store.save();
        }
    }

    pub fn open_settings(&mut self, cx: &mut Context<Self>) {
        self.settings_open = true;
        cx.notify();
    }

    pub fn close_settings(&mut self, cx: &mut Context<Self>) {
        self.settings_open = false;
        cx.notify();
    }

    pub fn toggle_git(&mut self, cx: &mut Context<Self>) {
        if self.git_panel_open {
            self.close_git(cx);
        } else {
            self.git_panel_open = true;
            self.refresh_git(cx);
        }
    }

    pub fn close_git(&mut self, cx: &mut Context<Self>) {
        self.git_panel_open = false;
        cx.notify();
    }

    pub fn set_git_tab(&mut self, tab: GitTab, cx: &mut Context<Self>) {
        self.git_tab = tab;
        cx.notify();
    }

    /// 打开全文搜索：首次打开时建索引（`talc-index`）与输入框。
    pub fn open_search(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.search_open = true;
        if self.index.is_none()
            && let Some(root) = &self.vault
        {
            match talc_index::Index::open(root) {
                Ok(index) => {
                    self.index = Some(index);
                    self.search_error = None;
                }
                Err(error) => self.search_error = Some(format!("{error:?}")),
            }
        }
        if self.search_input.is_none() {
            let input = cx.new(|cx| InputState::new(window, cx).placeholder("搜索全文…"));
            self.search_sub = Some(cx.observe(&input, |this, _, cx| this.run_search(cx)));
            self.search_input = Some(input);
        }
        if self.replace_input.is_none() {
            self.replace_input =
                Some(cx.new(|cx| InputState::new(window, cx).placeholder("替换为…")));
        }
        // 截图与手动验收用：TALC_SEARCH_QUERY 预填关键词。
        if let Ok(query) = std::env::var("TALC_SEARCH_QUERY")
            && let Some(input) = self.search_input.clone()
        {
            input.update(cx, |state, cx| state.set_value(query, window, cx));
        }
        self.run_search(cx);
    }

    pub fn close_search(&mut self, cx: &mut Context<Self>) {
        self.search_open = false;
        cx.notify();
    }

    fn run_search(&mut self, cx: &mut Context<Self>) {
        let query = self
            .search_input
            .as_ref()
            .map(|input| input.read(cx).value().to_string())
            .unwrap_or_default();

        self.search_results.clear();
        self.search_total = 0;

        if query.trim().is_empty() {
            cx.notify();
            return;
        }

        match &self.index {
            Some(index) => {
                let result = index.search(&query, 200);
                self.search_total = result.total;
                self.search_results = result
                    .hits
                    .into_iter()
                    .map(|hit| (hit.path, hit.line, hit.text))
                    .collect();
                self.search_error = None;
            }
            None => {
                if self.search_error.is_none() {
                    self.search_error = Some("索引不可用".into());
                }
            }
        }
        cx.notify();
    }

    /// 点搜索结果：拼回绝对路径并打开（行定位留到后续）。
    pub fn open_search_hit(&mut self, path: &str, cx: &mut Context<Self>) {
        let Some(root) = self.vault.clone() else {
            return;
        };
        let target = root.join(path);
        self.open_path(&target, cx);
        self.close_search(cx);
    }

    /// 新建笔记：列出库内 `templates/` 下的模板，选一个套用。
    pub fn open_new_note(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.new_note_open = true;
        self.new_note_error = None;
        self.new_templates.clear();

        if let Some(root) = self.vault.clone()
            && let Ok(nodes) = talc_vault::list_tree(&root, 3)
        {
            for node in nodes {
                if matches!(node.kind, talc_vault::NodeKind::Dir) {
                    continue;
                }
                if !node.path.contains("templates") || !node.path.ends_with(".md") {
                    continue;
                }
                if let Ok(text) = talc_vault::read_text(std::path::Path::new(&node.path)) {
                    self.new_templates.push((node.name, text));
                }
            }
        }
        self.new_template_selected = if self.new_templates.is_empty() {
            None
        } else {
            Some(0)
        };

        if self.new_note_input.is_none() {
            let input = cx.new(|cx| InputState::new(window, cx).placeholder("文件名（不含 .md）"));
            self.new_note_input = Some(input);
        }
        cx.notify();
    }

    pub fn close_new_note(&mut self, cx: &mut Context<Self>) {
        self.new_note_open = false;
        cx.notify();
    }

    pub fn select_template(&mut self, index: usize, cx: &mut Context<Self>) {
        self.new_template_selected = Some(index);
        cx.notify();
    }

    /// 按输入的名字建文件：套模板内容，建好直接打开。
    pub fn create_note(&mut self, cx: &mut Context<Self>) {
        let Some(root) = self.vault.clone() else {
            self.new_note_error = Some("先打开一个库".into());
            cx.notify();
            return;
        };
        let name = self
            .new_note_input
            .as_ref()
            .map(|input| input.read(cx).value().trim().to_string())
            .unwrap_or_default();

        if name.is_empty() {
            self.new_note_error = Some("文件名不能为空".into());
            cx.notify();
            return;
        }
        if name.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|']) {
            self.new_note_error = Some("文件名包含非法字符".into());
            cx.notify();
            return;
        }

        let path = root.join(format!("{name}.md"));
        let content = self
            .new_template_selected
            .and_then(|index| self.new_templates.get(index))
            .map(|(_, text)| text.clone())
            .unwrap_or_else(|| format!("# {name}\n\n"));

        match talc_vault::create_note(&path, &content) {
            Ok(()) => {
                self.reload_tree();
                self.open_path(&path, cx);
                self.new_note_open = false;
                self.new_note_error = None;
            }
            Err(error) => self.new_note_error = Some(format!("{error:?}")),
        }
        cx.notify();
    }

    /// 全部替换：跳过有未保存改动的标签，替换后刷新索引与已打开的干净标签。
    pub fn replace_all(&mut self, cx: &mut Context<Self>) {
        let query = self
            .search_input
            .as_ref()
            .map(|input| input.read(cx).value().to_string())
            .unwrap_or_default();
        let replacement = self
            .replace_input
            .as_ref()
            .map(|input| input.read(cx).value().to_string())
            .unwrap_or_default();

        if query.trim().is_empty() {
            self.replace_message = Some("先输入搜索词".into());
            cx.notify();
            return;
        }

        let Some(root) = self.vault.clone() else {
            self.replace_message = Some("先打开一个库".into());
            cx.notify();
            return;
        };

        let skip: Vec<String> = self
            .tabs
            .iter()
            .filter(|tab| tab.dirty)
            .filter_map(|tab| {
                tab.path
                    .strip_prefix(&root)
                    .ok()
                    .map(|path| path.to_string_lossy().replace('\\', "/"))
            })
            .collect();

        let Some(index) = &self.index else {
            self.replace_message = Some("索引不可用".into());
            cx.notify();
            return;
        };

        match index.replace(&query, &replacement, &skip) {
            Ok(report) => {
                self.index = talc_index::Index::build(&root).ok();
                for tab in self.tabs.iter_mut().filter(|tab| !tab.dirty) {
                    if let Ok(text) = talc_vault::read_text(&tab.path) {
                        tab.text = text;
                    }
                }
                self.replace_message = Some(format!(
                    "替换 {} 处 · {} 个文件{}",
                    report.count,
                    report.files.len(),
                    if report.skipped.is_empty() {
                        String::new()
                    } else {
                        format!(" · 跳过 {}", report.skipped.len())
                    }
                ));
                self.run_search(cx);
            }
            Err(error) => self.replace_message = Some(format!("{error:?}")),
        }
        cx.notify();
    }

    /// 图谱：环形布局，度数决定点的大小；边数只统计展示（绘制留后续）。
    pub fn open_graph(&mut self, cx: &mut Context<Self>) {
        self.graph_open = true;
        let Some(root) = self.vault.clone() else {
            self.graph_error = Some("先打开一个库".into());
            cx.notify();
            return;
        };
        if self.index.is_none() {
            match talc_index::Index::build(&root) {
                Ok(index) => self.index = Some(index),
                Err(error) => {
                    self.graph_error = Some(format!("{error:?}"));
                    cx.notify();
                    return;
                }
            }
        }
        let Some(index) = &self.index else {
            return;
        };

        let data = index.graph(&talc_index::GraphQuery::default());
        self.graph_edges = data.edges.len();
        let limit = data.nodes.len().clamp(1, 160);
        let mut nodes = Vec::with_capacity(limit);
        for (position, node) in data.nodes.iter().take(limit).enumerate() {
            let angle = position as f32 / limit as f32 * std::f32::consts::TAU
                - std::f32::consts::FRAC_PI_2;
            nodes.push(GraphNodeView {
                id: node.id.clone(),
                label: node.label.clone(),
                degree: node.degree,
                resolved: node.resolved,
                x: 0.5 + angle.cos() * 0.38,
                y: 0.5 + angle.sin() * 0.38,
            });
        }
        let index_of: std::collections::HashMap<&str, usize> = nodes
            .iter()
            .enumerate()
            .map(|(index, node)| (node.id.as_str(), index))
            .collect();
        let links: Vec<(usize, usize)> = data
            .edges
            .iter()
            .filter_map(|edge| {
                let from = *index_of.get(edge.source.as_str())?;
                let to = *index_of.get(edge.target.as_str())?;
                Some((from, to))
            })
            .collect();

        self.graph_nodes = nodes;
        self.graph_links = links;
        self.graph_error = None;
        cx.notify();
    }

    pub fn close_graph(&mut self, cx: &mut Context<Self>) {
        self.graph_open = false;
        cx.notify();
    }

    pub fn open_graph_node(&mut self, id: &str, cx: &mut Context<Self>) {
        let Some(root) = self.vault.clone() else {
            return;
        };
        self.open_path(&root.join(id), cx);
        self.close_graph(cx);
    }

    /// 附件面板：列出库内 `attachments/` 下的文件，点一个就把 Markdown 链接插到当前笔记末尾。
    pub fn open_attachments(&mut self, cx: &mut Context<Self>) {
        self.attachments_open = true;
        self.attachments.clear();
        self.attachments_error = None;

        let Some(root) = self.vault.clone() else {
            self.attachments_error = Some("先打开一个库".into());
            cx.notify();
            return;
        };

        match talc_vault::list_tree(&root, 3) {
            Ok(nodes) => {
                for node in nodes {
                    if matches!(node.kind, talc_vault::NodeKind::Dir) {
                        continue;
                    }
                    let path = node.path.replace('\\', "/");
                    if !path.contains("attachments/") {
                        continue;
                    }
                    let relative = path
                        .split("attachments/")
                        .nth(1)
                        .map(|tail| format!("attachments/{tail}"))
                        .unwrap_or(path);
                    self.attachments.push((node.name, relative));
                }
            }
            Err(error) => self.attachments_error = Some(format!("{error:?}")),
        }
        cx.notify();
    }

    pub fn close_attachments(&mut self, cx: &mut Context<Self>) {
        self.attachments_open = false;
        cx.notify();
    }

    /// 把链接追加到当前笔记末尾并落盘；没有打开笔记时提示。
    pub fn insert_attachment(&mut self, relative: &str, cx: &mut Context<Self>) {
        let Some(index) = (!self.tabs.is_empty()).then_some(self.active) else {
            self.attachments_error = Some("先打开一篇笔记".into());
            cx.notify();
            return;
        };
        let is_image = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"]
            .iter()
            .any(|ext| relative.to_lowercase().ends_with(ext));
        let snippet = if is_image {
            format!("\n![]({relative})\n")
        } else {
            format!("\n[{relative}]({relative})\n")
        };

        if let Some(tab) = self.tabs.get_mut(index) {
            if !tab.text.ends_with('\n') && !tab.text.is_empty() {
                tab.text.push('\n');
            }
            tab.text.push_str(&snippet);
            let text = tab.text.clone();
            tab.dirty = false;
            let path = tab.path.clone();
            if let Err(error) = talc_vault::write_text(&path, &text) {
                self.attachments_error = Some(format!("{error:?}"));
            }
        }
        self.editor = None;
        self.editor_tab = None;
        self.editor_sub = None;
        self.attachments_open = false;
        cx.notify();
    }

    pub fn ensure_search(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.search_input.is_none() {
            let input = cx.new(|cx| InputState::new(window, cx).placeholder("搜索全文…"));
            self.search_sub = Some(cx.observe(&input, |this, _, cx| this.run_search(cx)));
            self.search_input = Some(input);
        }
        if self.replace_input.is_none() {
            self.replace_input =
                Some(cx.new(|cx| InputState::new(window, cx).placeholder("替换为…")));
        }
        self.run_search(cx);
    }

    pub fn set_side_view(&mut self, view: SideView, window: &mut Window, cx: &mut Context<Self>) {
        let same = self.side_view == view && self.side_open;
        self.side_view = view;
        self.side_open = !same;
        match view {
            SideView::Search => self.ensure_search(window, cx),
            SideView::Tags => self.refresh_tags(),
            SideView::Trash => self.refresh_trash(),
            _ => {}
        }
        cx.notify();
    }

    pub fn refresh_tags(&mut self) {
        let Some(root) = self.vault.clone() else {
            return;
        };
        if self.index.is_none() {
            self.index = talc_index::Index::build(&root).ok();
        }
        let Some(index) = &self.index else {
            return;
        };
        fn walk(nodes: &[talc_index::TagNode], out: &mut Vec<(String, usize)>) {
            for node in nodes {
                out.push((node.name.clone(), node.count));
                walk(&node.children, out);
            }
        }
        let mut out = Vec::new();
        walk(&index.tags(), &mut out);
        self.tags = out;
    }

    pub fn refresh_trash(&mut self) {
        let Some(root) = self.vault.clone() else {
            return;
        };
        self.trash = talc_vault::list_trash(&root).unwrap_or_default();
    }

    pub fn refresh_links(&mut self) {
        self.backlinks.clear();
        self.outgoing.clear();
        let Some(root) = self.vault.clone() else {
            return;
        };
        let Some(tab) = self.tabs.get(self.active) else {
            return;
        };
        let Ok(relative) = tab.path.strip_prefix(&root) else {
            return;
        };
        let relative = relative.to_string_lossy().replace('\\', "/");
        if self.index.is_none() {
            self.index = talc_index::Index::build(&root).ok();
        }
        let Some(index) = &self.index else {
            return;
        };
        let links = index.links_of(&relative);
        self.backlinks = links
            .backlinks
            .iter()
            .map(|link| (link.path.clone(), link.text.clone(), link.line))
            .collect();
        self.outgoing = links
            .outgoing
            .iter()
            .map(|link| (link.target.clone(), link.resolved.is_some(), link.line))
            .collect();
    }

    fn refresh_outline(&mut self) {
        self.outline.clear();
        let Some(tab) = self.tabs.get(self.active) else {
            return;
        };
        for line in tab.text.lines() {
            let trimmed = line.trim_start();
            let level = trimmed.chars().take_while(|c| *c == '#').count();
            if level == 0 || level > 6 {
                continue;
            }
            let text = trimmed[level..].trim();
            if !text.is_empty() {
                self.outline.push((level as u8, text.to_string()));
            }
        }
    }

    pub fn toggle_aside(&mut self, cx: &mut Context<Self>) {
        self.aside_open = !self.aside_open;
        if self.aside_open {
            self.refresh_links();
            self.refresh_outline();
        }
        cx.notify();
    }

    pub fn set_aside_tab(&mut self, tab: AsideTab, cx: &mut Context<Self>) {
        self.aside_tab = tab;
        self.aside_open = true;
        match tab {
            AsideTab::Backlinks | AsideTab::Outgoing => self.refresh_links(),
            AsideTab::Outline => self.refresh_outline(),
            AsideTab::Props => {}
        }
        cx.notify();
    }
    /// 全局快捷键：Ctrl+P 快速切换、Ctrl+, 设置、Ctrl+Shift+F 搜索、Ctrl+W 关标签。
    pub fn handle_shortcut(
        &mut self,
        event: &gpui_kit::KeyDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let keystroke = &event.keystroke;
        if !keystroke.modifiers.control {
            return;
        }

        match keystroke.key.as_str() {
            "p" => self.quick_open(window, cx),
            "," => self.open_settings(cx),
            "w" => {
                if !self.tabs.is_empty() {
                    self.close_tab(self.active, cx);
                }
            }
            "f" if keystroke.modifiers.shift => self.open_search(window, cx),
            _ => return,
        }
        cx.stop_propagation();
        cx.notify();
    }

    pub fn open_snapshots(&mut self, cx: &mut Context<Self>) {
        let (Some(root), Some(tab)) = (
            self.vault.clone(),
            self.active_tab().map(|t| t.path.clone()),
        ) else {
            self.snapshot_error = Some("先打开一篇笔记".into());
            self.snapshots_open = true;
            cx.notify();
            return;
        };
        match talc_vault::list_snapshots(&root, &tab) {
            Ok(mut snapshots) => {
                snapshots.sort_by_key(|snapshot| std::cmp::Reverse(snapshot.at));
                self.snapshots = snapshots;
                self.snapshot_error = None;
                self.snapshot_preview = None;
                self.snapshot_selected = None;
            }
            Err(error) => {
                self.snapshots.clear();
                self.snapshot_error = Some(format!("{error:?}"));
            }
        }
        self.snapshots_open = true;
        cx.notify();
    }

    pub fn close_snapshots(&mut self, cx: &mut Context<Self>) {
        self.snapshots_open = false;
        cx.notify();
    }

    /// 选中一条快照：读出来放在右侧预览里，不写盘。
    pub fn select_snapshot(&mut self, id: u64, cx: &mut Context<Self>) {
        let (Some(root), Some(tab)) = (
            self.vault.clone(),
            self.active_tab().map(|t| t.path.clone()),
        ) else {
            return;
        };
        match talc_vault::read_snapshot(&root, &tab, id) {
            Ok(text) => {
                self.snapshot_selected = Some(id);
                self.snapshot_preview = Some(text);
                self.snapshot_error = None;
            }
            Err(error) => self.snapshot_error = Some(format!("{error:?}")),
        }
        cx.notify();
    }

    /// 把预览里的版本写回磁盘与当前标签。
    pub fn restore_snapshot(&mut self, cx: &mut Context<Self>) {
        let (Some(text), Some(tab)) = (
            self.snapshot_preview.clone(),
            self.active_tab().map(|t| t.path.clone()),
        ) else {
            return;
        };
        if let Err(error) = talc_vault::write_text(&tab, &text) {
            self.snapshot_error = Some(format!("{error:?}"));
            cx.notify();
            return;
        }
        if let Some(open) = self.tabs.get_mut(self.active) {
            open.text = text.clone();
            open.dirty = false;
        }
        // 编辑器缓存里的旧正文已经过期：丢掉实体，下次渲染按新正文重建。
        self.editor = None;
        self.editor_tab = None;
        self.editor_sub = None;
        self.close_snapshots(cx);
        cx.notify();
    }

    /// 刷新 Git 面板：状态走 `talc_git::status`，提交走 `log_cached`（40 条）。
    pub fn refresh_git(&mut self, cx: &mut Context<Self>) {
        let Some(root) = self.vault.clone() else {
            self.git = None;
            self.git_error = Some("先打开一个库".into());
            cx.notify();
            return;
        };

        match talc_git::status(&root) {
            Ok(status) => {
                let commits = talc_git::log_cached(&root, 40, 0)
                    .unwrap_or_default()
                    .into_iter()
                    .map(|commit| (commit.short, commit.date, commit.subject))
                    .collect();
                self.git = Some(GitSnapshot {
                    branch: status.branch,
                    ahead: status.ahead,
                    behind: status.behind,
                    changes: status
                        .changes
                        .into_iter()
                        .map(|change| (change.code, change.path))
                        .collect(),
                    commits,
                });
                self.git_error = None;
            }
            Err(error) => {
                self.git = None;
                self.git_error = Some(format!("{error:?}"));
            }
        }
        cx.notify();
    }

    pub fn set_settings_tab(&mut self, tab: SettingsTab, cx: &mut Context<Self>) {
        self.settings_tab = tab;
        cx.notify();
    }

    /// 改设置：合并 patch、重建主题、落盘。
    pub fn update_settings(&mut self, patch: SettingsPatch, cx: &mut Context<Self>) {
        self.settings = self.settings.apply(&patch);
        self.rebuild_theme();
        if let Ok(text) = serde_json::to_string(&self.settings) {
            self.store.put(SETTINGS_KEY, text);
            self.store.save();
        }
        cx.notify();
    }

    pub fn rebuild_theme(&mut self) {
        self.theme = Theme::new(
            settings::resolve_theme(self.settings.appearance.theme, self.system_dark),
            self.settings.appearance.accent,
            self.settings.appearance.size,
            self.settings.appearance.width,
        );
    }

    pub fn toggle_capability(
        &mut self,
        capability: Capability,
        enabled: bool,
        cx: &mut Context<Self>,
    ) {
        self.capabilities.set(capability, enabled);
        if let Ok(text) = serde_json::to_string(&self.capabilities) {
            self.store.put(CAPABILITIES_KEY, text);
            self.store.save();
        }
        cx.notify();
    }

    pub fn set_blog_draft(&mut self, draft: bool, cx: &mut Context<Self>) {
        let Some(root) = self
            .vault
            .as_ref()
            .map(|root| root.to_string_lossy().to_string())
        else {
            return;
        };
        self.blog_configs.update(
            &root,
            &BlogConfigPatch {
                article_dir: None,
                draft: Some(draft),
            },
        );
        self.blog = self.blog_configs.get(&root);
        if let Ok(text) = serde_json::to_string(&self.blog_configs) {
            self.store.put(BLOG_CONFIG_KEY, text);
            self.store.save();
        }
        cx.notify();
    }

    pub fn font(&self) -> &'static str {
        FONT_UI
    }

    pub fn persist(&mut self) {
        self.store.save();
    }

    /// 启动时带库的欢迎屏文案要显示路径尾名。
    pub fn vault_name(&self) -> String {
        self.vault
            .as_ref()
            .and_then(|path| path.file_name())
            .map(|name| name.to_string_lossy().to_string())
            .unwrap_or_else(|| "未打开库".into())
    }
}

impl Workspace {
    /// 词数统计：与 WebView 版的中英混排口径一致（中文按字、拉丁按词）。
    pub fn word_count(text: &str) -> usize {
        let mut count = 0;
        let mut in_word = false;
        for ch in text.chars() {
            if ch.is_ascii_alphanumeric() {
                if !in_word {
                    count += 1;
                    in_word = true;
                }
            } else {
                in_word = false;
                if ('\u{4e00}'..='\u{9fa5}').contains(&ch) {
                    count += 1;
                }
            }
        }
        count
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn word_count_counts_chinese_per_character_and_latin_per_word() {
        assert_eq!(Workspace::word_count("hello world"), 2);
        assert_eq!(Workspace::word_count("中文三个字"), 5);
        assert_eq!(Workspace::word_count("hello 中文"), 3);
        assert_eq!(Workspace::word_count(""), 0);
    }

    #[test]
    fn collapsed_directories_hide_their_subtree() {
        let dir = std::env::temp_dir().join("talc-p3b-tree-test");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        std::fs::write(dir.join("a.md"), "a").unwrap();
        std::fs::write(dir.join("sub/b.md"), "b").unwrap();

        let nodes = talc_vault::list_tree(&dir, 3).unwrap();
        let files: Vec<FileNode> = nodes
            .iter()
            .map(|node| FileNode {
                name: node.name.clone(),
                path: PathBuf::from(&node.path),
                is_dir: matches!(node.kind, NodeKind::Dir),
                depth: node.depth,
            })
            .collect();
        let root = dir.clone();
        let mut collapsed = BTreeSet::new();
        collapsed.insert(root.join("sub"));

        let workspace_view = |files: &[FileNode], collapsed: &BTreeSet<PathBuf>| {
            let mut out = Vec::new();
            let mut skip_depth: Option<usize> = None;
            for node in files {
                if let Some(depth) = skip_depth {
                    if node.depth > depth {
                        continue;
                    }
                    skip_depth = None;
                }
                out.push(node.clone());
                if node.is_dir && collapsed.contains(&node.path) {
                    skip_depth = Some(node.depth);
                }
            }
            out
        };

        let visible = workspace_view(&files, &collapsed);
        assert!(visible.iter().any(|node| node.name == "a.md"));
        assert!(
            !visible.iter().any(|node| node.name == "b.md"),
            "折叠的目录不能露出子文件"
        );

        let _ = std::fs::remove_dir_all(&dir);
    }
}

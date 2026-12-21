//! 静态站点识别与画像。
//!
//! 识别本身很浅（标记文件 + 内容目录）；深的一层在 `profile`：这个仓库里哪些文件
//! 决定行为、目录标题从哪来、内容模板长什么样。两者都只读，不碰用户文件。

mod articles;
mod assets;
mod audit;
mod check;
mod config;
mod config_file;
mod covers;
mod data;
mod dev;
mod dict;
mod market;
mod new_article;
mod patch;
mod profile;
mod scaffold;
mod search;
mod sections;
mod theme;

pub use articles::{list_articles, Article};
pub use assets::{asset_dirs, AssetDir};
pub use audit::{check_site, SiteIssue};
pub use check::{check, Issue};
pub use config::{site_config, ConfigEntry, ConfigShape};
pub use config_file::{list_config_files, read_config, write_config, ConfigFileInfo};
pub use covers::{
    assign_cover, assign_covers, cover_config, delete_cover, import_cover, remove_cover,
    rename_cover, resize_cover, save_cover_config, scan_covers, undo_cover, ArticleCover,
    CoverAssignItem, CoverCandidate, CoverConfig, CoverDeleteResult, CoverFolderInfo, CoverImage,
    CoverIndex, CoverKind, CoverPatchResult, CoverRef, CoverRenameResult, CoverResizeResult,
    CoverSize, CoverStatus, FolderScore, GroupInfo, RemoteCover, RemotePolicy, ScanGroup,
    ScoreReason,
};
pub use data::{list_data, patch_entry, DataEntry, DataField, DataFile};
pub use dev::{
    dev_command, install_command, needs_install, script_command, site_scripts, DevCommand,
    ScriptKind, SiteScript,
};
pub use dict::{ConfigFieldView, ConfigKind, Risk};
pub use market::{check_install, finish_install, git_available, InstallResult};
pub use new_article::create_article;
pub use patch::{patch_config, PatchResult};
pub use profile::{
    detect, BundleRule, ConfigFile, ConfigFormat, ConfigRole, ContentRoot, ParseMode, RootKind,
    SectionRules, SiteProfile, Taxonomy,
};
pub use scaffold::{create_site, NewSite, NewSiteOptions, FRAMEWORKS};
pub use search::{search_articles, ArticleHit, ArticleSearch};
pub use sections::{list_sections, Section};
pub use theme::{list_themes, remove_target, switch_theme, update_theme, ThemeInfo, ThemeSource};

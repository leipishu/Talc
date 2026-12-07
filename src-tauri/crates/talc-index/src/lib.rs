//! 笔记索引：把链接、标签、标题、任务、正文一次性收进内存，
//! 让搜索、反链、出链、标签面板都变成查表而不是全盘扫描。
//!
//! 对外只暴露三件事：`Index`（构建与查询）、`search`（查询语法）、
//! `IndexStatus`（状态栏要的进度）。文件监听在 `talc-watch`，两者互不认识，
//! 由 Tauri 层把"监听事件"翻译成"更新索引"。

mod index;
mod model;
mod parse;
mod query;
mod rename;
mod replace;
mod resolve;
mod search;
mod store;
mod yaml;

pub use index::{line_text, now_secs, Index};
pub use model::{
    BacklinkRef, GraphData, GraphEdge, GraphNode, GraphQuery, Heading, IndexState, IndexStatus,
    LinkInfo, LinkKind, LinkRef, NoteBrief, NoteMeta, OutgoingRef, RenameReport, ReplaceReport,
    SearchHit, SearchResult, Span, TagNode, TaskRef,
};
pub use query::{parse as parse_query, Query};
pub use search::{contains, find_ci};

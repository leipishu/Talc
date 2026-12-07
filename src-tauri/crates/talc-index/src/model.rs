//! 索引里流动的数据。全部可序列化：IPC 直接把结果交给前端，
//! 持久化也复用同一套结构，不另建一份"存储格式"。

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// 一个标题。`line` 是整篇文档里的 1 基行号（含 front-matter）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct Heading {
    pub level: u8,
    pub text: String,
    pub line: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum LinkKind {
    /// `[[笔记]]`
    Wiki,
    /// `[文字](笔记.md)`
    Markdown,
}

/// 一条链接（含嵌入）。`start`/`end` 是**目标文本**在全文里的字节区间：
/// 重命名时只替换这一段，`[[`、`|别名`、`#标题` 都原样保留。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct LinkRef {
    pub target: String,
    /// `[[笔记#标题]]` 的标题部分；`[[笔记#^abc]]` 的块 id 也放这里
    pub sub: Option<String>,
    /// `[[笔记|别名]]`
    pub alias: Option<String>,
    pub kind: LinkKind,
    pub embed: bool,
    /// 1 基行号
    pub line: usize,
    pub start: usize,
    pub end: usize,
    /// 解析出来的库内相对路径；未解析为 None
    pub resolved: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct TaskRef {
    pub line: usize,
    pub text: String,
    pub done: bool,
}

/// 一篇笔记的元数据。正文不进这里——它单独存在索引条目里，
/// 只给搜索用，不进 IPC。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct NoteMeta {
    /// 库内相对路径，分隔符统一成 `/`
    pub path: String,
    #[ts(type = "number")]
    pub mtime: u64,
    #[ts(type = "number")]
    pub size: u64,
    /// 首个 H1；没有就用文件名
    pub title: String,
    pub aliases: Vec<String>,
    pub tags: Vec<String>,
    pub headings: Vec<Heading>,
    pub links: Vec<LinkRef>,
    pub tasks: Vec<TaskRef>,
}

/// 给前端的轻量列表项：快速切换、双链补全、标签都靠它。
/// 一万篇大约 1MB，一次取回之后前端本地过滤，不再每键一次 IPC。
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct NoteBrief {
    pub path: String,
    pub title: String,
    pub aliases: Vec<String>,
    pub tags: Vec<String>,
    #[ts(type = "number")]
    pub mtime: u64,
}

/// 反链：谁引用了这一篇，在第几行。
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct BacklinkRef {
    pub path: String,
    pub line: usize,
    pub text: String,
    pub embed: bool,
}

/// 出链：这一篇指向了谁（含未解析）。
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct OutgoingRef {
    pub target: String,
    pub resolved: Option<String>,
    pub line: usize,
    pub text: String,
    pub embed: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct LinkInfo {
    pub backlinks: Vec<BacklinkRef>,
    pub outgoing: Vec<OutgoingRef>,
}

/// 命中区间：UTF-16 列偏移。前端直接按这个下标切字符串，
/// 中文、emoji 都不会错位。
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct Span {
    pub start: usize,
    pub end: usize,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct SearchHit {
    pub path: String,
    pub title: String,
    /// 1 基行号
    pub line: usize,
    pub text: String,
    pub spans: Vec<Span>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct SearchResult {
    pub hits: Vec<SearchHit>,
    /// 命中行总数（截断前）
    pub total: usize,
    pub files: usize,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct TagNode {
    pub name: String,
    /// 含子标签的总数
    pub count: usize,
    pub children: Vec<TagNode>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct GraphNode {
    pub id: String,
    pub label: String,
    pub tags: Vec<String>,
    pub degree: usize,
    /// false = 未解析的目标（磁盘上还没有这一篇），前端画成虚线
    pub resolved: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct GraphEdge {
    pub source: String,
    pub target: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct GraphData {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
}

/// 图谱的取数条件。一次请求拿全：过滤、局部跳数、未解析节点都在 Rust 侧算完，
/// 前端只做布局与绘制，不为了"换个过滤"再来回传一遍边表。
#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase", default)]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct GraphQuery {
    /// 只看带这个标签（含子标签）的笔记
    pub tag: Option<String>,
    /// 标题或路径包含这段文字
    pub search: Option<String>,
    /// 局部图谱的中心笔记（库内相对路径）
    pub focus: Option<String>,
    /// 0 = 全库；1..=3 = 从 `focus` 出发的跳数，超出按 3 处理
    pub depth: usize,
    /// 是否保留孤立节点（度数为 0）
    pub orphans: bool,
    /// 是否把未解析的链接目标也画成节点
    pub unresolved: bool,
}

impl Default for GraphQuery {
    fn default() -> Self {
        // 与旧行为一致：全库、保留孤立节点、不画未解析
        Self {
            tag: None,
            search: None,
            focus: None,
            depth: 0,
            orphans: true,
            unresolved: false,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct RenameReport {
    pub files: Vec<String>,
    pub rewritten: usize,
    /// 编辑器里有未保存改动、因此没有改写的文件
    pub skipped: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct ReplaceReport {
    pub files: Vec<String>,
    pub count: usize,
    /// 因为编辑器里有未保存改动而跳过的文件
    pub skipped: Vec<String>,
}

/// 索引当前在做什么。前端据此决定要不要显示进度，所以是枚举而不是字符串。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub enum IndexState {
    Idle,
    Building,
    Ready,
    Error,
}

/// 索引状态。`state` 只有四种：`idle` / `building` / `ready` / `error`。
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct IndexStatus {
    pub state: IndexState,
    #[ts(type = "number")]
    pub rev: u64,
    pub notes: usize,
    pub links: usize,
    pub root: Option<String>,
    #[ts(type = "number")]
    pub built_at: u64,
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    /// IPC 传的是 JS 对象：字段可能只给一部分，名字是 camelCase。
    /// 这条用例守住命令层的入参形状——签名收成一个 `GraphQuery` 之后，
    /// 少了它就只能靠手动点界面才发现字段对不上。
    #[test]
    fn graph_query_accepts_partial_camel_case_json() {
        let query: GraphQuery =
            serde_json::from_str(r#"{"tag":"项目","focus":"索引.md","depth":2}"#).unwrap();
        assert_eq!(query.tag.as_deref(), Some("项目"));
        assert_eq!(query.focus.as_deref(), Some("索引.md"));
        assert_eq!(query.depth, 2);
        // 没给的字段走 Default：保留孤立节点、不画未解析
        assert!(query.orphans);
        assert!(!query.unresolved);
        assert!(query.search.is_none());

        let empty: GraphQuery = serde_json::from_str("{}").unwrap();
        assert!(empty.orphans);
        assert_eq!(empty.depth, 0);
    }
}

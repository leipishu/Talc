import { invoke } from "@tauri-apps/api/core";
import { requireDesktop } from "./desktop";
import type { FileStamp } from "./index";
import type { GraphData } from "./bindings/GraphData";
import type { GraphQuery } from "./bindings/GraphQuery";
import type { Heading } from "./bindings/Heading";
import type { IndexState } from "./bindings/IndexState";
import type { IndexStatus } from "./bindings/IndexStatus";
import type { LinkInfo } from "./bindings/LinkInfo";
import type { NoteBrief } from "./bindings/NoteBrief";
import type { RenameReport } from "./bindings/RenameReport";
import type { ReplaceReport } from "./bindings/ReplaceReport";
import type { SearchResult } from "./bindings/SearchResult";
import type { TagNode } from "./bindings/TagNode";

/** 笔记索引的 IPC 边界。Rust 侧的 `talc-index` 是唯一实现，
 *  前端不自己扫目录、不自己解析 Markdown——两边各算一遍必然对不上。
 *
 *  一次交互一次往返：搜索一次调用、反链一次调用；不做逐键 IPC。 */

export type { BacklinkRef } from "./bindings/BacklinkRef";
export type { GraphData } from "./bindings/GraphData";
export type { GraphEdge } from "./bindings/GraphEdge";
export type { GraphNode } from "./bindings/GraphNode";
export type { GraphQuery } from "./bindings/GraphQuery";
export type { Heading } from "./bindings/Heading";
export type { IndexState } from "./bindings/IndexState";
export type { IndexStatus } from "./bindings/IndexStatus";
export type { LinkInfo } from "./bindings/LinkInfo";
export type { NoteBrief } from "./bindings/NoteBrief";
export type { OutgoingRef } from "./bindings/OutgoingRef";
export type { RenameReport } from "./bindings/RenameReport";
export type { ReplaceReport } from "./bindings/ReplaceReport";
export type { SearchHit } from "./bindings/SearchHit";
export type { SearchResult } from "./bindings/SearchResult";
export type { Span } from "./bindings/Span";
export type { TagNode } from "./bindings/TagNode";

/** 索引事件的载荷。`changed` 为空表示"整体刷新"，不是"什么都没变"。 */
export interface IndexEvent {
  rev: number;
  changed: string[];
  state: IndexState;
}

/** 图谱的取数条件：Rust 的 `GraphQuery` 每个字段都可以缺省，缺省即"全库、保留孤立"。 */
export type GraphFilter = Partial<GraphQuery>;

/** 一份历史快照。`id` 是文件名里的毫秒时间戳，读与回滚时原样传回。 */
export interface Snapshot {
  id: number;
  /** unix 秒 */
  at: number;
  size: number;
}

export async function notesIndexOpen(root: string): Promise<IndexStatus> {
  requireDesktop();
  return invoke<IndexStatus>("notes_index_open", { root });
}

export async function notesIndexRebuild(root: string): Promise<IndexStatus> {
  requireDesktop();
  return invoke<IndexStatus>("notes_index_rebuild", { root });
}

export async function notesIndexClose(): Promise<void> {
  requireDesktop();
  await invoke("notes_index_close");
}

export async function notesMeta(root: string): Promise<NoteBrief[]> {
  requireDesktop();
  return invoke<NoteBrief[]>("notes_meta", { root });
}

/** 批量指纹：冲突轮询一次问完所有打开的文件（绝对路径），与 `paths` 等长。 */
export async function notesStamps(paths: string[]): Promise<(FileStamp | null)[]> {
  requireDesktop();
  return invoke<(FileStamp | null)[]>("notes_stamps", { paths });
}

/** 增量元数据：索引事件只带变更路径，按路径补列表，避免每次保存重传全库。 */
export async function notesBriefs(root: string, paths: string[]): Promise<NoteBrief[]> {
  requireDesktop();
  return invoke<NoteBrief[]>("notes_briefs", { root, paths });
}

export async function notesSearch(root: string, query: string, limit = 500): Promise<SearchResult> {
  requireDesktop();
  return invoke<SearchResult>("notes_search", { root, query, limit });
}

/** 替换。`skip` 是编辑器里有未保存改动的相对路径，后端不写这些文件。 */
export async function notesReplace(
  root: string,
  query: string,
  replacement: string,
  skip: string[],
): Promise<ReplaceReport> {
  requireDesktop();
  return invoke<ReplaceReport>("notes_replace", { root, query, replacement, skip });
}

export async function notesLinks(root: string, path: string): Promise<LinkInfo> {
  requireDesktop();
  return invoke<LinkInfo>("notes_links", { root, path });
}

export async function notesHeadings(root: string, path: string): Promise<Heading[]> {
  requireDesktop();
  return invoke<Heading[]>("notes_headings", { root, path });
}

export async function notesTags(root: string): Promise<TagNode[]> {
  requireDesktop();
  return invoke<TagNode[]>("notes_tags", { root });
}

/** 改名/移动。`updateLinks` 打开时全库指向它的链接一起改写。 */
export async function notesRename(
  root: string,
  from: string,
  to: string,
  updateLinks = true,
  skip: string[] = [],
): Promise<RenameReport> {
  requireDesktop();
  return invoke<RenameReport>("notes_rename", { root, from, to, updateLinks, skip });
}

export async function notesResolve(
  root: string,
  from: string,
  target: string,
): Promise<string | null> {
  requireDesktop();
  return invoke<string | null>("notes_resolve", { root, from, target });
}

/** 图谱：一次拿回节点与边。`filter` 里的字段都可以缺省，缺省即"全库、保留孤立"。 */
export async function notesGraph(root: string, filter: GraphFilter = {}): Promise<GraphData> {
  requireDesktop();
  return invoke<GraphData>("notes_graph", {
    root,
    query: {
      tag: filter.tag ?? null,
      search: filter.search ?? null,
      focus: filter.focus ?? null,
      depth: filter.depth ?? 0,
      orphans: filter.orphans ?? true,
      unresolved: filter.unresolved ?? false,
    },
  });
}

/** 保存正文：覆盖前先在 `.talc/snapshots/` 留一份，返回快照 id（新建文件为 null）。 */
export async function notesSave(
  root: string,
  path: string,
  content: string,
  encoding?: string,
): Promise<number | null> {
  requireDesktop();
  return invoke<number | null>("notes_save", { root, path, content, encoding });
}

export interface DecodedText {
  text: string;
  encoding: string;
}

/** 读笔记并识别编码：UTF-8 / UTF-8 BOM / GB18030。 */
export async function notesReadEncoded(root: string, path: string): Promise<DecodedText> {
  requireDesktop();
  return invoke<DecodedText>("notes_read_encoded", { root, path });
}

export async function notesSnapshots(root: string, path: string): Promise<Snapshot[]> {
  requireDesktop();
  return invoke<Snapshot[]>("notes_snapshots", { root, path });
}

export async function notesSnapshotRead(root: string, path: string, id: number): Promise<string> {
  requireDesktop();
  return invoke<string>("notes_snapshot_read", { root, path, id });
}

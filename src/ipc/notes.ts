import { invoke } from "@tauri-apps/api/core";
import { requireDesktop } from "./desktop";

/** 笔记索引的 IPC 边界。Rust 侧的 `talc-index` 是唯一实现，
 *  前端不自己扫目录、不自己解析 Markdown——两边各算一遍必然对不上。
 *
 *  一次交互一次往返：搜索一次调用、反链一次调用；不做逐键 IPC。 */

export interface IndexStatus {
  state: "idle" | "building" | "ready";
  rev: number;
  notes: number;
  links: number;
  root: string | null;
  builtAt: number;
}

/** 索引事件的载荷。`changed` 为空表示"整体刷新"，不是"什么都没变"。 */
export interface IndexEvent {
  rev: number;
  changed: string[];
  state: string;
}

export interface NoteBrief {
  path: string;
  title: string;
  aliases: string[];
  tags: string[];
  mtime: number;
}

export interface Span {
  start: number;
  end: number;
}

export interface SearchHit {
  path: string;
  title: string;
  line: number;
  text: string;
  spans: Span[];
}

export interface SearchResult {
  hits: SearchHit[];
  total: number;
  files: number;
  truncated: boolean;
}

export interface BacklinkRef {
  path: string;
  line: number;
  text: string;
  embed: boolean;
}

export interface OutgoingRef {
  target: string;
  resolved: string | null;
  line: number;
  text: string;
  embed: boolean;
}

export interface LinkInfo {
  backlinks: BacklinkRef[];
  outgoing: OutgoingRef[];
}

export interface Heading {
  level: number;
  text: string;
  line: number;
}

export interface TagNode {
  name: string;
  count: number;
  children: TagNode[];
}

export interface RenameReport {
  files: string[];
  rewritten: number;
  skipped: string[];
}

export interface ReplaceReport {
  files: string[];
  count: number;
  skipped: string[];
}

export async function notesIndexOpen(root: string): Promise<IndexStatus> {
  requireDesktop();
  return invoke<IndexStatus>("notes_index_open", { root });
}

export async function notesIndexStatus(): Promise<IndexStatus> {
  requireDesktop();
  return invoke<IndexStatus>("notes_index_status");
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

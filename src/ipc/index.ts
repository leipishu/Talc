import { invoke } from "@tauri-apps/api/core";
import { requireDesktop } from "./desktop";

export { isDesktop, DesktopOnlyError } from "./desktop";
export * from "./git";

export interface VaultNode {
  name: string;
  path: string;
  kind: "dir" | "file";
  depth: number;
}

export interface SiteProfile {
  id: string;
  name: string;
  content_roots: string[];
  front_matter: string;
  marker: string;
}

export type ArticleKind = "post" | "page" | "meta";

export interface Article {
  path: string;
  title: string;
  date: string;
  draft: boolean;
  tags: string[];
  kind: ArticleKind;
}

export interface Issue {
  level: "error" | "warn" | "note";
  code: string;
  message: string;
  line: number;
}

/** 文件指纹：外部编辑器改过文件之后，这两项至少有一个变。 */
export interface FileStamp {
  mtime: number;
  size: number;
}

/** 回收站条目。`original` 是删除时在库里的相对路径。 */
export interface TrashEntry {
  path: string;
  name: string;
  original: string;
  deletedAt: number;
  size: number;
}

export async function readDocument(path: string): Promise<string> {
  requireDesktop();
  return invoke<string>("read_document", { path });
}

export async function writeDocument(path: string, content: string): Promise<void> {
  requireDesktop();
  await invoke("write_document", { path, content });
}

export async function fileStamp(path: string): Promise<FileStamp> {
  requireDesktop();
  return invoke<FileStamp>("file_stamp", { path });
}

/** 交给系统默认浏览器打开，不在 WebView 里跳转。 */
export async function openExternal(url: string): Promise<void> {
  requireDesktop();
  await invoke("open_external", { url });
}

export async function listTree(path: string, depth = 4): Promise<VaultNode[]> {
  requireDesktop();
  return invoke<VaultNode[]>("list_tree", { path, depth });
}

export async function createNote(path: string, content: string): Promise<void> {
  requireDesktop();
  await invoke("create_note", { path, content });
}

export async function createDir(path: string): Promise<void> {
  requireDesktop();
  await invoke("create_dir", { path });
}

/** 在系统文件管理器里定位这个文件（Windows 选中，macOS 用 Finder 指出）。 */
export async function revealPath(path: string): Promise<void> {
  requireDesktop();
  await invoke("reveal_path", { path });
}

export async function renamePath(from: string, to: string): Promise<void> {
  requireDesktop();
  await invoke("rename_path", { from, to });
}

/** 删除 = 移进仓库根的 .talc/trash，返回新位置。 */
export async function trashPath(root: string, path: string): Promise<string> {
  requireDesktop();
  return invoke<string>("trash_path", { root, path });
}

/** 落一张附件（base64，可带 data: 前缀），返回相对库根的路径。 */
export interface ObsidianProfile {
  found: boolean;
  attachmentDir?: string | null;
  newNoteLocation?: "root" | "current" | "folder" | null;
  newNoteDir?: string | null;
  dailyDir?: string | null;
  dailyFormat?: string | null;
  dailyTemplate?: string | null;
}

/** 只读探测 Obsidian 配置；没有 .obsidian 时 found=false。 */
export async function probeObsidian(root: string): Promise<ObsidianProfile> {
  requireDesktop();
  return invoke<ObsidianProfile>("notes_probe_obsidian", { root });
}

export async function saveAttachment(
  root: string,
  name: string,
  data: string,
  dir?: string,
): Promise<string> {
  requireDesktop();
  return invoke<string>("save_attachment", { root, name, data, dir });
}

/** 覆盖磁盘前先备份磁盘版本，返回备份的相对路径。 */
export async function writeConflict(root: string, name: string, content: string): Promise<string> {
  requireDesktop();
  return invoke<string>("write_conflict", { root, name, content });
}

export async function listTrash(root: string): Promise<TrashEntry[]> {
  requireDesktop();
  return invoke<TrashEntry[]>("list_trash", { root });
}

/** 恢复一条，返回落回的位置（原位被占时自动加序号）。 */
export async function restoreTrash(root: string, path: string): Promise<string> {
  requireDesktop();
  return invoke<string>("restore_trash", { root, path });
}

export async function purgeTrash(root: string, path: string): Promise<void> {
  requireDesktop();
  await invoke("purge_trash", { root, path });
}

export async function emptyTrash(root: string): Promise<void> {
  requireDesktop();
  await invoke("empty_trash", { root });
}

export async function detectSite(path: string): Promise<SiteProfile | null> {
  requireDesktop();
  return invoke<SiteProfile | null>("detect_site", { path });
}

export async function listArticles(path: string): Promise<Article[]> {
  requireDesktop();
  return invoke<Article[]>("list_articles", { path });
}

/** 一条博客搜索命中。一行一条：一篇最多返回一处（正文优先，其次标题与字段）。 */
export interface ArticleHit {
  path: string;
  title: string;
  date: string;
  tags: string[];
  draft: boolean;
  kind: ArticleKind;
  /** 命中行（从 1 起）；命中标题、标签或 front-matter 时为 0 */
  line: number;
  snippet: string;
  /** 命中的 front-matter 键；正文与标题命中为 null */
  field: string | null;
}

export interface ArticleSearch {
  hits: ArticleHit[];
  /** 匹配篇数，可能大于 hits.length（被 limit 截断时） */
  total: number;
  /** 这次查询扫过多少篇 */
  scanned: number;
  truncated: boolean;
}

/** 查询语法：裸词搜标题 / 正文 / 标签 / 路径，`key:value` 过滤 front-matter，
 *  `-` 取反。解析在 `talc-site::search_articles`，前端不再复制一份。 */
export async function searchArticles(
  root: string,
  query: string,
  limit = 200,
): Promise<ArticleSearch> {
  requireDesktop();
  return invoke<ArticleSearch>("search_articles", { path: root, query, limit });
}

export async function newArticle(
  path: string,
  title: string,
  date: string,
  dir?: string,
  draft = true,
): Promise<string> {
  requireDesktop();
  return invoke<string>("new_article", { path, title, date, dir, draft });
}

export async function checkDocument(path: string | null, source: string): Promise<Issue[]> {
  requireDesktop();
  return invoke<Issue[]>("check_document", { path, source });
}

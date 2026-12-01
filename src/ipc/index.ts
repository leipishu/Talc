import { invoke } from "@tauri-apps/api/core";

/** True only inside the desktop shell. The browser build keeps working with
 *  in-memory sample data so `pnpm dev` stays usable for UI work. */
export const isDesktop =
  typeof window !== "undefined" &&
  "__TAURI_INTERNALS__" in (window as unknown as Record<string, unknown>);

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

export interface GitChange {
  /** 相对仓库根，`/` 分隔 */
  path: string;
  /** 两列 porcelain 原始码，例如 `M `、` M`、`??` */
  code: string;
  /** 已暂存的那一列 */
  staged: string;
  /** 工作区那一列 */
  worktree: string;
}

export interface RepoStatus {
  branch: string;
  ahead: number;
  behind: number;
  changes: GitChange[];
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

export interface BlameLine {
  line: number;
  content: string;
  hash: string;
  short: string;
  author: string;
  date: string;
  summary: string;
}

/** 文件指纹：外部编辑器改过文件之后，这两项至少有一个变。 */
export interface FileStamp {
  mtime: number;
  size: number;
}

export interface Backlink {
  path: string;
  line: number;
  text: string;
}

/** 全文搜索命中：行号从 1 开始，路径相对仓库根。 */
export interface Hit {
  path: string;
  line: number;
  text: string;
}

export class DesktopOnlyError extends Error {
  readonly code = "desktop.only";
}

function requireDesktop(): void {
  if (!isDesktop) throw new DesktopOnlyError("此操作仅在桌面版可用");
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

export async function renamePath(from: string, to: string): Promise<void> {
  requireDesktop();
  await invoke("rename_path", { from, to });
}

/** 删除 = 移进仓库根的 .talc/trash，返回新位置。 */
export async function trashPath(root: string, path: string): Promise<string> {
  requireDesktop();
  return invoke<string>("trash_path", { root, path });
}

export async function searchText(root: string, query: string, limit = 80): Promise<Hit[]> {
  requireDesktop();
  return invoke<Hit[]>("search_text", { path: root, query, limit });
}

/** 今日日记：没有就建一份，返回路径。 */
export async function ensureDaily(root: string, date: string): Promise<string> {
  requireDesktop();
  return invoke<string>("ensure_daily", { path: root, date });
}

export async function detectSite(path: string): Promise<SiteProfile | null> {
  requireDesktop();
  return invoke<SiteProfile | null>("detect_site", { path });
}

export async function renderMarkdown(source: string): Promise<string> {
  requireDesktop();
  return invoke<string>("render_markdown", { source });
}

export async function gitStatus(path: string): Promise<RepoStatus> {
  requireDesktop();
  return invoke<RepoStatus>("git_status", { path });
}

export interface Commit {
  hash: string;
  short: string;
  author: string;
  date: string;
  subject: string;
}

export async function gitLog(path: string, limit = 30): Promise<Commit[]> {
  requireDesktop();
  return invoke<Commit[]>("git_log", { path, limit });
}

export async function gitDiff(
  path: string,
  file: string | null,
  staged = false,
  commit: string | null = null,
): Promise<string> {
  requireDesktop();
  return invoke<string>("git_diff", { path, file, staged, commit });
}

export async function gitBlame(path: string, file: string): Promise<BlameLine[]> {
  requireDesktop();
  return invoke<BlameLine[]>("git_blame", { path, file });
}

export async function gitStage(path: string, files: string[]): Promise<void> {
  requireDesktop();
  await invoke("git_stage", { path, files });
}

export async function gitUnstage(path: string, files: string[]): Promise<void> {
  requireDesktop();
  await invoke("git_unstage", { path, files });
}

export async function gitDiscard(path: string, files: string[]): Promise<void> {
  requireDesktop();
  await invoke("git_discard", { path, files });
}

export async function gitCommit(
  path: string,
  message: string,
  files: string[] = [],
): Promise<void> {
  requireDesktop();
  await invoke("git_commit", { path, message, files });
}

export async function gitPush(path: string): Promise<void> {
  requireDesktop();
  await invoke("git_push", { path });
}

export async function findBacklinks(path: string, target: string): Promise<Backlink[]> {
  requireDesktop();
  return invoke<Backlink[]>("find_backlinks", { path, target });
}

export async function listArticles(path: string): Promise<Article[]> {
  requireDesktop();
  return invoke<Article[]>("list_articles", { path });
}

export async function newArticle(path: string, title: string, date: string): Promise<string> {
  requireDesktop();
  return invoke<string>("new_article", { path, title, date });
}

export async function checkDocument(path: string | null, source: string): Promise<Issue[]> {
  requireDesktop();
  return invoke<Issue[]>("check_document", { path, source });
}

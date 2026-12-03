import { invoke } from "@tauri-apps/api/core";
import { requireDesktop } from "./desktop";

export interface GitChange {
  /** 相对仓库根，`/` 分隔 */
  path: string;
  /** 两列 porcelain 原始码，例如 `M `、` M`、`??` */
  code: string;
  /** 已暂存的那一列 */
  staged: string;
  /** 工作区那一列 */
  worktree: string;
  /** 改名 / 复制之前的路径 */
  origin?: string | null;
  /** 这个文件处于冲突状态（UU/AA/DU/…） */
  conflicted?: boolean;
}

export interface RepoStatus {
  branch: string;
  ahead: number;
  behind: number;
  changes: GitChange[];
  /** 跟踪的上游分支，没有则为空串 */
  upstream?: string;
  /** 合并进行中 */
  merging?: boolean;
  conflicted?: number;
}

export interface Commit {
  hash: string;
  short: string;
  author: string;
  date: string;
  /** Unix 秒，界面用来按天分组 */
  time: number;
  subject: string;
  /** `%D`：分支与标签装饰，逗号分隔 */
  refs: string;
  parents: string[];
}

export interface Snapshot {
  status: RepoStatus;
  log: Commit[];
}

export interface Branch {
  name: string;
  short: string;
  date: string;
  subject: string;
  current: boolean;
  remote: boolean;
  upstream: string;
}

export interface FileStat {
  path: string;
  /** M | A | D | R | C */
  status: string;
  add: number;
  del: number;
  binary: boolean;
}

export interface CommitDetail {
  hash: string;
  short: string;
  author: string;
  email: string;
  date: string;
  subject: string;
  body: string;
  parents: string[];
  refs: string;
  files: FileStat[];
}

export interface MergeOutcome {
  /** up-to-date | fast-forward | merged | conflict */
  kind: string;
  conflicts: string[];
  message: string;
}

export interface DiffLine {
  kind: "add" | "del" | "ctx";
  /** 旧文件里的行号（新增行为 null） */
  old: number | null;
  /** 新文件里的行号（删除行为 null） */
  new: number | null;
  text: string;
}

export interface DiffHunk {
  old_start: number;
  old_lines: number;
  new_start: number;
  new_lines: number;
  section: string;
  lines: DiffLine[];
}

export interface DiffFile {
  old_path: string;
  new_path: string;
  /** modified | added | deleted | renamed | copied */
  status: string;
  binary: boolean;
  add: number;
  del: number;
  hunks: DiffHunk[];
}

export interface StructuredDiff {
  files: DiffFile[];
  add: number;
  del: number;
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

export async function gitStatus(path: string): Promise<RepoStatus> {
  requireDesktop();
  return invoke<RepoStatus>("git_status", { path });
}

/** 面板首屏：状态 + 第一页历史，一次 IPC。 */
export async function gitSnapshot(path: string, limit = 60): Promise<Snapshot> {
  requireDesktop();
  return invoke<Snapshot>("git_snapshot", { path, limit });
}

export async function gitLog(path: string, limit = 60, skip = 0): Promise<Commit[]> {
  requireDesktop();
  return invoke<Commit[]>("git_log", { path, limit, skip });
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

/** 结构化 diff：行号与 hunk 边界由 Rust 解析，前端只负责排版。 */
export async function gitDiffStructured(
  path: string,
  file: string | null,
  staged = false,
  commit: string | null = null,
): Promise<StructuredDiff> {
  requireDesktop();
  return invoke<StructuredDiff>("git_diff_structured", { path, file, staged, commit });
}

export async function gitCommitDetail(path: string, hash: string): Promise<CommitDetail> {
  requireDesktop();
  return invoke<CommitDetail>("git_commit_detail", { path, hash });
}

export async function gitBranches(path: string): Promise<Branch[]> {
  requireDesktop();
  return invoke<Branch[]>("git_branches", { path });
}

export async function gitCheckout(path: string, reference: string): Promise<void> {
  requireDesktop();
  await invoke("git_checkout", { path, reference });
}

export async function gitCreateBranch(path: string, name: string): Promise<void> {
  requireDesktop();
  await invoke("git_create_branch", { path, name });
}

export async function gitFetch(path: string): Promise<void> {
  requireDesktop();
  await invoke("git_fetch", { path });
}

export async function gitMerge(path: string, reference: string): Promise<MergeOutcome> {
  requireDesktop();
  return invoke<MergeOutcome>("git_merge", { path, reference });
}

export async function gitMergeAbort(path: string): Promise<void> {
  requireDesktop();
  await invoke("git_merge_abort", { path });
}

export async function gitConflicts(path: string): Promise<string[]> {
  requireDesktop();
  return invoke<string[]>("git_conflicts", { path });
}

export async function gitResolve(
  path: string,
  file: string,
  side: "ours" | "theirs",
): Promise<void> {
  requireDesktop();
  await invoke("git_resolve", { path, file, side });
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

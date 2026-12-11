import { invoke } from "@tauri-apps/api/core";
import type { RepoStatus } from "./bindings/RepoStatus";
import type { Commit } from "./bindings/Commit";
import type { GitSnapshot as Snapshot } from "./bindings/GitSnapshot";
import type { Branch } from "./bindings/Branch";
import type { CommitDetail } from "./bindings/CommitDetail";
import type { MergeOutcome } from "./bindings/MergeOutcome";
import type { Diff as StructuredDiff } from "./bindings/Diff";
import { requireDesktop } from "./desktop";

export type { Change as GitChange } from "./bindings/Change";

export type { RepoStatus } from "./bindings/RepoStatus";

export type { Commit } from "./bindings/Commit";

export type { GitSnapshot as Snapshot } from "./bindings/GitSnapshot";

export type { Branch } from "./bindings/Branch";

export type { FileStat } from "./bindings/FileStat";

export type { CommitDetail } from "./bindings/CommitDetail";

export type { MergeOutcome } from "./bindings/MergeOutcome";

export type { DiffLine } from "./bindings/DiffLine";

export type { Hunk as DiffHunk } from "./bindings/Hunk";

export type { FileDiff as DiffFile } from "./bindings/FileDiff";

export type { Diff as StructuredDiff } from "./bindings/Diff";

export async function gitStatus(path: string): Promise<RepoStatus> {
  requireDesktop();
  return invoke<RepoStatus>("git_status", { path });
}

/** 打开工作区时调用：把 `<根>/.talc/` 补进仓库的本地忽略列表（`.git/info/exclude`），
 *  不改被跟踪的 `.gitignore`。返回是否真的写了；不在仓库里或已经被忽略都是 `false`。 */
export async function ignoreTalc(root: string): Promise<boolean> {
  requireDesktop();
  return invoke<boolean>("git_ignore_talc", { root });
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

/** 源码模式行标的基线：index 里这一篇的文本。`null` = 没有基线
 *  （未跟踪 / 不在仓库 / 二进制），调用方按空文本处理。 */
export async function gitFileBaseline(root: string, file: string): Promise<string | null> {
  requireDesktop();
  return invoke<string | null>("git_file_baseline", { root, file });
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

export async function gitResolve(
  path: string,
  file: string,
  side: "ours" | "theirs",
): Promise<void> {
  requireDesktop();
  await invoke("git_resolve", { path, file, side });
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

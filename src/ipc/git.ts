import { invoke } from "@tauri-apps/api/core";
import type { RepoStatus } from "./bindings/RepoStatus";
import type { Commit } from "./bindings/Commit";
import type { GitSnapshot as Snapshot } from "./bindings/GitSnapshot";
import type { RefSnapshot } from "./bindings/RefSnapshot";
import type { RepoInfo } from "./bindings/RepoInfo";
import type { Identity } from "./bindings/Identity";
import type { CommitDetail } from "./bindings/CommitDetail";
import type { GitOutcome } from "./bindings/GitOutcome";
import type { Diff as StructuredDiff } from "./bindings/Diff";
import type { CompareResult } from "./bindings/CompareResult";
import type { CommitGraphQuery } from "./bindings/CommitGraphQuery";
import type { GraphPage } from "./bindings/GraphPage";
import { requireDesktop } from "./desktop";

export type { Change as GitChange } from "./bindings/Change";

export type { RepoStatus } from "./bindings/RepoStatus";

export type { Commit } from "./bindings/Commit";

export type { GitSnapshot as Snapshot } from "./bindings/GitSnapshot";

export type { RefInfo } from "./bindings/RefInfo";

export type { RefSnapshot } from "./bindings/RefSnapshot";

export type { RemoteInfo } from "./bindings/RemoteInfo";

export type { StashInfo } from "./bindings/StashInfo";

export type { SubmoduleInfo } from "./bindings/SubmoduleInfo";

export type { RepoInfo } from "./bindings/RepoInfo";

export type { Identity } from "./bindings/Identity";

export type { OperationState } from "./bindings/OperationState";

export type { RefLabel } from "./bindings/RefLabel";

export type { GitOutcome } from "./bindings/GitOutcome";

export type { FileStat } from "./bindings/FileStat";

export type { CommitDetail } from "./bindings/CommitDetail";

export type { DiffLine } from "./bindings/DiffLine";

export type { Hunk as DiffHunk } from "./bindings/Hunk";

export type { FileDiff as DiffFile } from "./bindings/FileDiff";

export type { Diff as StructuredDiff } from "./bindings/Diff";

export type { CompareResult } from "./bindings/CompareResult";

export type { CommitGraphQuery as GraphQuery } from "./bindings/CommitGraphQuery";

export type { GraphPage } from "./bindings/GraphPage";

export type { GraphRow } from "./bindings/GraphRow";

// ── queries ───────────────────────────────────────────────────────────────

export async function gitRepoInfo(path: string): Promise<RepoInfo> {
  requireDesktop();
  return invoke<RepoInfo>("git_repo_info", { path });
}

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

/** 启动台首屏：状态 + 第一页历史，一次 IPC。 */
export async function gitSnapshot(path: string, limit = 60): Promise<Snapshot> {
  requireDesktop();
  return invoke<Snapshot>("git_snapshot", { path, limit });
}

export async function gitLog(path: string, limit = 60, skip = 0): Promise<Commit[]> {
  requireDesktop();
  return invoke<Commit[]>("git_log", { path, limit, skip });
}

/** 分支 / 远程 / 标签 / 暂存的完整快照。 */
export async function gitRefs(path: string): Promise<RefSnapshot> {
  requireDesktop();
  return invoke<RefSnapshot>("git_refs", { path });
}

/** 提交图：Rust 侧遍历全部引用并算好 lane，前端只绘制。 */
export async function gitGraph(path: string, query: CommitGraphQuery): Promise<GraphPage> {
  requireDesktop();
  return invoke<GraphPage>("git_graph", { path, query });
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

export async function gitIdentity(path: string): Promise<Identity | null> {
  requireDesktop();
  return invoke<Identity | null>("git_identity", { path });
}

/** 开始监听仓库的 `.git` 目录：终端里的 checkout / commit / fetch 也会让面板刷新。 */
export async function gitWatch(path: string): Promise<boolean> {
  requireDesktop();
  return invoke<boolean>("git_watch", { path });
}

// ── staging & commits ─────────────────────────────────────────────────────

export async function gitStage(path: string, files: string[]): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_stage", { path, files });
}

export async function gitUnstage(path: string, files: string[]): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_unstage", { path, files });
}

/** 块级暂存：`staged` 表示当前看的是已暂存差异（反向取消该块）。 */
export async function gitStageHunk(
  path: string,
  file: string,
  hunk: number,
  staged: boolean,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_stage_hunk", { path, file, hunk, staged });
}

export async function gitDiscard(path: string, files: string[]): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_discard", { path, files });
}

export async function gitCommit(
  path: string,
  message: string,
  amend = false,
  stageAll = false,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_commit", { path, message, amend, stageAll });
}

// ── branches & history operations ─────────────────────────────────────────

export async function gitCheckout(
  path: string,
  reference: string,
  allowStash = false,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_checkout", { path, reference, allowStash });
}

export async function gitCreateBranch(
  path: string,
  name: string,
  startPoint: string | null = null,
  checkout = true,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_create_branch", { path, name, startPoint, checkout });
}

export async function gitRenameBranch(
  path: string,
  oldName: string,
  newName: string,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_rename_branch", { path, old: oldName, new: newName });
}

export async function gitDeleteBranch(
  path: string,
  name: string,
  remote = false,
  force = false,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_delete_branch", { path, name, remote, force });
}

export async function gitSetUpstream(
  path: string,
  name: string,
  upstream: string | null,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_set_upstream", { path, name, upstream });
}

export async function gitCompare(path: string, base: string, head: string): Promise<CompareResult> {
  requireDesktop();
  return invoke<CompareResult>("git_compare", { path, base, head });
}

export async function gitCompareDiff(
  path: string,
  base: string,
  head: string,
  file: string,
): Promise<StructuredDiff> {
  requireDesktop();
  return invoke<StructuredDiff>("git_compare_diff", { path, base, head, file });
}

export async function gitMerge(path: string, reference: string): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_merge", { path, reference });
}

export async function gitRebase(path: string, onto: string): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_rebase", { path, onto });
}

export async function gitOperation(path: string, action: string): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_operation", { path, action });
}

export async function gitResolve(
  path: string,
  file: string,
  side: "ours" | "theirs" | "both" | "mark",
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_resolve", { path, file, side });
}

export async function gitReset(
  path: string,
  reference: string,
  mode: "soft" | "mixed" | "hard",
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_reset", { path, reference, mode });
}

export async function gitCherryPick(path: string, hash: string): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_cherry_pick", { path, hash });
}

export async function gitRevert(path: string, hash: string): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_revert", { path, hash });
}

export async function gitPush(path: string, force = false): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_push", { path, force });
}

export async function gitFetch(
  path: string,
  remote: string | null = null,
  prune = false,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_fetch", { path, remote, prune });
}

export async function gitPull(path: string, strategy: string | null = null): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_pull", { path, strategy });
}

export async function gitSync(path: string): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_sync", { path });
}

export async function gitUndoLastCommit(path: string): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_undo_last_commit", { path });
}

export async function gitStashPush(
  path: string,
  message: string | null = null,
  includeUntracked = false,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_stash_push", { path, message, includeUntracked });
}

export async function gitStashApply(path: string, index: number, pop = false): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_stash_apply", { path, index, pop });
}

export async function gitStashDrop(path: string, index: number): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_stash_drop", { path, index });
}

export async function gitStashDiff(path: string, index: number): Promise<StructuredDiff> {
  requireDesktop();
  return invoke<StructuredDiff>("git_stash_diff", { path, index });
}

export async function gitRemoteAdd(path: string, name: string, url: string): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_remote_add", { path, name, url });
}

export async function gitRemoteRemove(path: string, name: string): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_remote_remove", { path, name });
}

export async function gitTagCreate(
  path: string,
  name: string,
  target: string | null = null,
  message: string | null = null,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_tag_create", { path, name, target, message });
}

export async function gitTagDelete(
  path: string,
  name: string,
  remote: string | null = null,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_tag_delete", { path, name, remote });
}

export async function gitTagPush(
  path: string,
  name: string,
  remote: string | null = null,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_tag_push", { path, name, remote });
}

export async function gitIdentitySet(
  path: string,
  name: string,
  email: string,
  global: boolean,
): Promise<void> {
  requireDesktop();
  await invoke("git_identity_set", { path, name, email, global });
}

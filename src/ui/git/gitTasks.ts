import { confirm } from "@tauri-apps/plugin-dialog";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import {
  gitBlame,
  gitCheckout,
  gitCommit,
  gitCreateBranch,
  gitDiscard,
  gitFetch,
  gitMerge,
  gitMergeAbort,
  gitPush,
  gitResolve,
  gitStage,
  gitUnstage,
  type GitChange,
} from "../../ipc";
import type { GitDeps, Runner } from "./gitRun";

async function toggleStage(deps: GitDeps, change: GitChange, stagedRow: boolean): Promise<void> {
  const root = deps.root();
  if (!root) return;
  if (stagedRow) await gitUnstage(root, [change.path]);
  else await gitStage(root, [change.path]);
}

async function discardFile(deps: GitDeps, change: GitChange): Promise<void> {
  const root = deps.root();
  if (!root) return;
  const ok = await confirm(t("git.discardAsk"), { title: t("git.discard"), kind: "warning" });
  if (!ok) return;
  await gitDiscard(root, [change.path]);
}

async function commitAll(deps: GitDeps, push: boolean): Promise<void> {
  const root = deps.root();
  if (!root) return;
  // 有暂存内容就只提交暂存的，否则提交全部改动
  await gitCommit(
    root,
    deps.message(),
    deps.staged().map((change) => change.path),
  );
  if (push) await gitPush(root);
  deps.setSheet(null);
  showToast(push ? t("git.donePushed") : t("git.done"));
}

/** 当前文件逐行追责。 */
function blameAction(deps: GitDeps, runner: Runner): () => void {
  return () => {
    const file = deps.currentFile();
    if (!file) return;
    runner.onRoot(async (root) => {
      try {
        deps.setBlame(await gitBlame(root, file));
      } catch {
        deps.setBlame([]);
      }
    });
  };
}

/** 合并结果 → 一句人话。 */
function mergeToast(kind: string): string {
  if (kind === "fast-forward") return t("git.fastForward");
  if (kind === "up-to-date") return t("git.mergeUpToDate");
  return t("git.mergeDone");
}

/** 改动列表、提交、分支与合并。 */
export function createTasks(deps: GitDeps, runner: Runner) {
  const { run, onRoot } = runner;

  return {
    toggle: (change: GitChange, stagedRow: boolean) =>
      run(() => toggleStage(deps, change, stagedRow)),

    discard: (change: GitChange) => run(() => discardFile(deps, change)),

    commit: (push: boolean) =>
      run(async () => {
        await commitAll(deps, push);
        deps.setMessage("");
      }),

    checkout: (reference: string) =>
      onRoot(async (root) => {
        await gitCheckout(root, reference);
        showToast(t("git.checkedOut", { name: reference }));
        await deps.loadBranches();
      }),

    createBranch: (name: string) =>
      onRoot(async (root) => {
        const clean = name.trim();
        if (!clean) return;
        await gitCreateBranch(root, clean);
        showToast(t("git.created", { name: clean }));
        await deps.loadBranches();
      }),

    merge: (reference: string) =>
      onRoot(async (root) => {
        const outcome = await gitMerge(root, reference);
        if (outcome.kind === "conflict") {
          showToast(t("git.conflictToast", { n: outcome.conflicts.length }));
          return;
        }
        showToast(mergeToast(outcome.kind));
        await deps.loadBranches();
      }),

    abortMerge: () =>
      onRoot(async (root) => {
        await gitMergeAbort(root);
        showToast(t("git.mergeAborted"));
      }),

    resolve: (path: string, side: "ours" | "theirs") =>
      onRoot(async (root) => {
        await gitResolve(root, path, side);
      }),

    fetch: () =>
      onRoot(async (root) => {
        await gitFetch(root);
        showToast(t("git.fetched"));
        await deps.loadBranches();
      }),

    loadBlame: blameAction(deps, runner),
  };
}

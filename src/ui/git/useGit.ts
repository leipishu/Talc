import { createResource, createSignal, type Setter } from "solid-js";
import { confirm } from "@tauri-apps/plugin-dialog";
import { useMode } from "../../app/modes/context";
import { relativeTo } from "../../app/paths";
import { refreshGit, showToast } from "../../app/store";
import {
  gitBlame,
  gitCommit,
  gitDiff,
  gitDiscard,
  gitLog,
  gitPush,
  gitStage,
  gitStatus,
  gitUnstage,
  isDesktop,
  type BlameLine,
  type GitChange,
} from "../../ipc";
import { t } from "../../i18n";

export type Tab = "changes" | "history" | "blame";
export interface DiffState {
  raw: string;
  title: string;
}

interface Ctx {
  root: () => string | null;
  busy: () => boolean;
  setBusy: Setter<boolean>;
  refresh: () => Promise<void>;
  setDiff: Setter<DiffState | null>;
  setBlame: Setter<BlameLine[] | null>;
}

function useStatus(root: () => string | null, rev: () => number) {
  return createResource(
    () => ({ path: root(), rev: rev() }),
    async (input) => {
      if (!isDesktop || !input.path) return null;
      try {
        return await gitStatus(input.path);
      } catch {
        return null;
      }
    },
  );
}

function useHistory(root: () => string | null, tab: () => Tab, rev: () => number) {
  return createResource(
    () => ({ path: root(), rev: rev(), on: tab() === "history" }),
    async (input) => {
      if (!input.on || !isDesktop || !input.path) return [];
      try {
        return await gitLog(input.path, 40);
      } catch {
        return [];
      }
    },
  );
}

async function showDiff(
  ctx: Ctx,
  file: string,
  staged: boolean,
  commit: string | null = null,
): Promise<void> {
  const root = ctx.root();
  if (!root) return;
  const raw = await gitDiff(root, commit ? null : file, staged, commit);
  ctx.setDiff({ raw, title: commit ? commit.slice(0, 7) : file });
}

async function toggleStage(ctx: Ctx, change: GitChange, stagedRow: boolean): Promise<void> {
  const root = ctx.root();
  if (!root) return;
  if (stagedRow) await gitUnstage(root, [change.path]);
  else await gitStage(root, [change.path]);
}

async function discardFile(ctx: Ctx, change: GitChange): Promise<void> {
  const root = ctx.root();
  if (!root) return;
  const ok = await confirm(t("git.discardAsk"), { title: t("git.discard"), kind: "warning" });
  if (!ok) return;
  await gitDiscard(root, [change.path]);
}

async function commitAll(
  ctx: Ctx,
  message: string,
  staged: string[],
  push: boolean,
): Promise<void> {
  const root = ctx.root();
  if (!root) return;
  // 有暂存内容就只提交暂存的，否则提交全部改动
  await gitCommit(root, message, staged);
  if (push) await gitPush(root);
  ctx.setDiff(null);
  showToast(push ? t("git.donePushed") : t("git.done"));
}

async function readBlame(ctx: Ctx, file: string): Promise<void> {
  const root = ctx.root();
  if (!root) return;
  try {
    ctx.setBlame(await gitBlame(root, file));
  } catch {
    ctx.setBlame([]);
  }
}

/** 统一包一层：忙碌标记 + 失败提示 + 完成后刷新状态。 */
async function runGuarded(ctx: Ctx, action: () => Promise<void>): Promise<void> {
  if (ctx.busy()) return;
  ctx.setBusy(true);
  try {
    await action();
    await ctx.refresh();
  } catch (error) {
    showToast(t("toast.gitFailed", { code: (error as { code?: string }).code ?? "git.failed" }));
  } finally {
    ctx.setBusy(false);
  }
}

export function useGit(tab: () => Tab) {
  const ctx = useMode();
  const [rev, setRev] = createSignal(0);
  const [busy, setBusy] = createSignal(false);
  const [message, setMessage] = createSignal("");
  const [diff, setDiff] = createSignal<DiffState | null>(null);
  const [blame, setBlame] = createSignal<BlameLine[] | null>(null);

  const root = () => ctx.session.root;
  const [status, { refetch }] = useStatus(root, rev);
  const [history] = useHistory(root, tab, rev);

  const refresh = async () => {
    refreshGit();
    setRev((value) => value + 1);
    await refetch();
  };

  const deps: Ctx = { root, busy, setBusy, refresh, setDiff, setBlame };
  const run = (action: () => Promise<void>) => void runGuarded(deps, action);

  const changes = () => status()?.changes ?? [];
  const currentFile = () => {
    const path = ctx.session.docPath;
    return root() && path ? relativeTo(root() ?? "", path) : null;
  };

  return {
    root,
    status,
    history,
    changes,
    busy,
    message,
    setMessage,
    diff,
    blame,
    currentFile,
    refresh,
    // 未跟踪文件两列都是 `?`，它不属于"已暂存"
    staged: () => changes().filter((change) => change.staged !== "" && change.staged !== "?"),
    unstaged: () => changes().filter((change) => change.worktree !== "" || change.code === "??"),
    closeDiff: () => setDiff(null),
    showDiff: (file: string, staged: boolean, commit?: string | null) =>
      run(() => showDiff(deps, file, staged, commit ?? null)),
    toggle: (change: GitChange, stagedRow: boolean) =>
      run(() => toggleStage(deps, change, stagedRow)),
    discard: (change: GitChange) => run(() => discardFile(deps, change)),
    commit: (push: boolean) => {
      const files = changes()
        .filter((change) => change.staged !== "" && change.staged !== "?")
        .map((change) => change.path);
      run(async () => {
        await commitAll(deps, message(), files, push);
        setMessage("");
      });
    },
    loadBlame: () => {
      const file = currentFile();
      if (file) run(() => readBlame(deps, file));
    },
  };
}

export type Git = ReturnType<typeof useGit>;

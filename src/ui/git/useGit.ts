import { createEffect, createSignal, on } from "solid-js";
import { useMode } from "../../app/modes/context";
import { relativeTo } from "../../app/paths";
import { gitRev } from "../../app/store";
import {
  gitBranches,
  gitLog,
  gitSnapshot,
  isDesktop,
  type BlameLine,
  type Branch,
  type Commit,
  type RepoStatus,
} from "../../ipc";
import { createSheetActions } from "./gitActions";
import { createRunner } from "./gitRun";
import { createTasks } from "./gitTasks";
import type { SheetState } from "./DiffView";

export type Tab = "changes" | "history" | "branches" | "blame";

/** 一页历史。滚动到底部时按同样的条数往后取。 */
export const PAGE = 60;

/** 未跟踪文件两列都是 `?`，它不属于"已暂存"。 */
function isStaged(staged: string): boolean {
  return staged !== "" && staged !== "?";
}

/** 状态 + 首页历史。刷新请求会合并：进行中再来一次，只补跑一次。 */
function createFeed(root: () => string | null) {
  const [status, setStatus] = createSignal<RepoStatus | null>(null);
  const [log, setLog] = createSignal<Commit[]>([]);
  const [more, setMore] = createSignal(false);
  const [exhausted, setExhausted] = createSignal(false);
  let inFlight = false;
  let queued = false;

  const refresh = async (): Promise<void> => {
    const target = root();
    if (!isDesktop || !target) {
      setStatus(null);
      setLog([]);
      return;
    }
    if (inFlight) {
      queued = true;
      return;
    }
    inFlight = true;
    try {
      const snapshot = await gitSnapshot(target, PAGE);
      setStatus(snapshot.status);
      setLog(snapshot.log);
      setExhausted(snapshot.log.length < PAGE);
    } catch {
      setStatus(null);
    } finally {
      inFlight = false;
      if (queued) {
        queued = false;
        void refresh();
      }
    }
  };

  const loadMore = async (): Promise<void> => {
    const target = root();
    if (!target || more() || exhausted()) return;
    setMore(true);
    try {
      const next = await gitLog(target, PAGE, log().length);
      if (next.length < PAGE) setExhausted(true);
      setLog((previous) => [...previous, ...next]);
    } catch {
      setExhausted(true);
    } finally {
      setMore(false);
    }
  };

  return { status, log, more, exhausted, refresh, loadMore };
}

/** 分支列表：只在切到分支页时取一次。 */
function createBranches(root: () => string | null, tab: () => Tab) {
  const [branches, setBranches] = createSignal<Branch[]>([]);

  const loadBranches = async (): Promise<void> => {
    const target = root();
    if (!target) return;
    try {
      setBranches(await gitBranches(target));
    } catch {
      setBranches([]);
    }
  };

  createEffect(
    on(tab, (current) => {
      if (current === "branches") void loadBranches();
    }),
  );

  return { branches, loadBranches };
}

export function useGit(tab: () => Tab) {
  const ctx = useMode();
  const root = () => ctx.session.root;

  const feed = createFeed(root);
  const { branches, loadBranches } = createBranches(root, tab);
  const [sheet, setSheet] = createSignal<SheetState | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [message, setMessage] = createSignal("");
  const [blame, setBlame] = createSignal<BlameLine[] | null>(null);

  // 仓库变化、存盘、提交、切分支都会 bump 全局计数，这里只认这一个来源
  createEffect(
    on(
      () => [root(), gitRev()] as const,
      () => void feed.refresh(),
      { defer: false },
    ),
  );

  const changes = () => feed.status()?.changes ?? [];
  const staged = () => changes().filter((change) => isStaged(change.staged));
  const currentFile = () => {
    const path = ctx.session.docPath;
    const base = root();
    return base && path ? relativeTo(base, path) : null;
  };

  const deps = {
    root,
    busy,
    setBusy,
    sheet,
    setSheet,
    changes,
    staged,
    message,
    setMessage,
    loadBranches,
    setBlame,
    currentFile,
  };
  const runner = createRunner(deps);

  return {
    root,
    sheet,
    busy,
    message,
    setMessage,
    blame,
    changes,
    staged,
    currentFile,
    ...feed,
    branches,
    loadBranches,
    unstaged: () => changes().filter((change) => change.worktree !== "" || change.code === "??"),
    conflicted: () => changes().filter((change) => change.conflicted),
    merging: () => feed.status()?.merging === true,
    ...createSheetActions(deps, runner),
    ...createTasks(deps, runner),
  };
}

export type Git = ReturnType<typeof useGit>;

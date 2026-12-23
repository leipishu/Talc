import { createEffect, createSignal, on } from "solid-js";
import { afterGitChange, gitGen, gitInfoOf, gitRefsOf, gitStatusOf } from "../../app/gitState";
import { refreshGit, showToast } from "../../app/store";
import { t } from "../../i18n";
import { gitLog, type Commit, type GitChange, type OperationState } from "../../ipc";
import { errorText } from "../../notes/errors";
import type { SheetState } from "./sheet";

/** 一页历史。滚动到底部时按同样的条数往后取。 */
export const PAGE = 60;

export const [sheet, setSheet] = createSignal<SheetState | null>(null);
export const [busy, setBusy] = createSignal(false);
export const [message, setMessage] = createSignal("");
export const [identityOpen, setIdentityOpen] = createSignal(false);
export const [outputOpen, setOutputOpen] = createSignal(false);
export const [graphOpen, setGraphOpen] = createSignal(false);
export const [log, setLog] = createSignal<Commit[]>([]);
export const [more, setMore] = createSignal(false);
export const [exhausted, setExhausted] = createSignal(false);

/** 比较视图的目标：`base`（通常是当前分支 HEAD）与 `head`（被比较的引用）。 */
export interface CompareTarget {
  base: string;
  head: string;
}

export const [compare, setCompare] = createSignal<CompareTarget | null>(null);

/** 未跟踪文件两列都是 `?`，它不属于"已暂存"。 */
export function isStaged(change: GitChange): boolean {
  return change.staged !== "" && change.staged !== "?";
}

export function changesOf(): GitChange[] {
  return gitStatusOf()?.changes ?? [];
}

export function stagedOf(): GitChange[] {
  return changesOf().filter(isStaged);
}

export function unstagedOf(): GitChange[] {
  return changesOf().filter((change) => change.worktree !== "" || change.code === "??");
}

export function conflictedOf(): GitChange[] {
  return changesOf().filter((change) => change.conflicted);
}

export function repoOperation(): OperationState | null {
  return gitStatusOf()?.operation ?? null;
}

export function branchesOf() {
  return gitRefsOf()?.refs ?? [];
}

export function repoInfo() {
  return gitInfoOf();
}

export async function reloadLog(root: string | null): Promise<void> {
  if (!root) {
    setLog([]);
    setExhausted(true);
    return;
  }
  try {
    const first = await gitLog(root, PAGE, 0);
    setLog(first);
    setExhausted(first.length < PAGE);
  } catch {
    setLog([]);
    setExhausted(true);
  }
}

export async function loadMoreLog(root: string | null): Promise<void> {
  if (!root || more() || exhausted()) return;
  setMore(true);
  try {
    const next = await gitLog(root, PAGE, log().length);
    if (next.length < PAGE) setExhausted(true);
    setLog((previous) => [...previous, ...next]);
  } catch {
    setExhausted(true);
  } finally {
    setMore(false);
  }
}

/** 历史列表跟着仓库根与 `gitGen`（引用变化）重取第一页。 */
export function startLogSync(root: () => string | null): void {
  createEffect(
    on(
      () => [root(), gitGen()] as const,
      () => void reloadLog(root()),
      { defer: false },
    ),
  );
}

/** 每个写动作统一包一层：忙碌标记、失败提示、完成后刷新状态与派生查询。 */
export function runGit(action: () => Promise<void>): void {
  if (busy()) return;
  setBusy(true);
  void (async () => {
    try {
      await action();
      refreshGit();
      await afterGitChange();
    } catch (error) {
      showToast(t("toast.gitFailed", { reason: errorText(error) }));
    } finally {
      setBusy(false);
    }
  })();
}

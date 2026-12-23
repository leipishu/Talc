import { openVirtual } from "../../../app/modes/tabs";
import { showToast } from "../../../app/store";
import { t } from "../../../i18n";
import {
  gitCommitDetail,
  gitCompareDiff,
  gitDiffStructured,
  gitStageHunk,
  gitStashDiff,
} from "../../../ipc";
import { errorText } from "../../../notes/errors";
import { reportOutcome } from "../outcome";
import { runGit, setSheet, sheet } from "../state";
import type { CommitSheetState, DiffSheetState } from "../sheet";

async function loadDiff(target: string, file: string, staged: boolean): Promise<void> {
  const diff = await gitDiffStructured(target, file, staged, null);
  const state: DiffSheetState = {
    kind: "diff",
    diff,
    title: file,
    subtitle: staged ? t("git.staged") : t("git.unstaged"),
    partial: { file, staged },
  };
  setSheet(state);
}

async function loadCommit(target: string, hash: string): Promise<void> {
  setSheet({ kind: "commit", detail: await gitCommitDetail(target, hash) });
}

async function loadWorking(target: string): Promise<void> {
  const diff = await gitDiffStructured(target, null, false, null);
  const state: DiffSheetState = {
    kind: "diff",
    diff,
    title: t("git.uncommitted"),
    subtitle: t("git.changes"),
  };
  setSheet(state);
}

async function loadCompareFile(
  target: string,
  base: string,
  head: string,
  file: string,
): Promise<void> {
  const diff = await gitCompareDiff(target, base, head, file);
  const state: DiffSheetState = {
    kind: "diff",
    diff,
    title: file,
    subtitle: `${base} → ${head}`,
  };
  setSheet(state);
}

export function reportFailure(error: unknown): void {
  showToast(t("toast.gitFailed", { reason: errorText(error) }));
}

async function loadStash(target: string, index: number): Promise<void> {
  const diff = await gitStashDiff(target, index);
  const state: DiffSheetState = {
    kind: "diff",
    diff,
    title: `stash@{${index}}`,
    subtitle: t("git.stash"),
  };
  setSheet(state);
}

/** 抽屉：看 diff、看单次提交、从提交里再点进某个文件。 */
export function createSheetActions(root: () => string | null) {
  const openDiff = (file: string, staged: boolean): void => {
    const target = root();
    if (target) void loadDiff(target, file, staged).catch(reportFailure);
  };

  const openCommit = (commit: { hash: string }): void => {
    const target = root();
    if (target) void loadCommit(target, commit.hash).catch(reportFailure);
  };

  const openCommitHash = (hash: string): void => {
    const target = root();
    if (target) void loadCommit(target, hash).catch(reportFailure);
  };

  const openDiffTab = (hash: string, path: string, parentShort = ""): void => {
    if (!hash || !path) return;
    openVirtual("diff", `${hash}|${parentShort}|${path}`);
  };

  // 提交详情里的文件：打开差异标签页，并把详情抽屉收起来
  const openCommitFile = (path: string): void => {
    const state = sheet();
    if (state?.kind !== "commit") return;
    openDiffTab(state.detail.hash, path, state.detail.parents[0]?.slice(0, 7) ?? "");
    setSheet(null);
  };

  const backToCommit = (): void => {
    const state = sheet();
    if (state?.kind === "diff" && state.back) {
      const back: CommitSheetState = { kind: "commit", detail: state.back };
      setSheet(back);
    }
  };

  const openStashDiff = (index: number): void => {
    const target = root();
    if (target) void loadStash(target, index).catch(reportFailure);
  };

  const openCompareFile = (base: string, head: string, file: string): void => {
    const target = root();
    if (target) void loadCompareFile(target, base, head, file).catch(reportFailure);
  };

  const openWorkingDiff = (): void => {
    const target = root();
    if (target) void loadWorking(target).catch(reportFailure);
  };

  return {
    openDiff,
    openCommit,
    openCommitHash,
    openCommitFile,
    openDiffTab,
    openCompareFile,
    openWorkingDiff,
    openStashDiff,
    backToCommit,
    closeSheet: () => setSheet(null),
  };
}

/** 逐块暂存 / 取消暂存：执行后重新取该文件的差异；没有剩余差异就关掉抽屉。 */
export function createHunkActions(root: () => string | null) {
  const stageHunk = (file: string, hunk: number, staged: boolean): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const outcome = await gitStageHunk(target, file, hunk, staged);
      reportOutcome(staged ? "unstage hunk" : "stage hunk", outcome, {
        log: outcome.kind !== "done",
      });
      try {
        const diff = await gitDiffStructured(target, file, staged, null);
        if (diff.files.length === 0) {
          setSheet(null);
          return;
        }
        setSheet({
          kind: "diff",
          diff,
          title: file,
          subtitle: staged ? t("git.staged") : t("git.unstaged"),
          partial: { file, staged },
        });
      } catch {
        // 刷新差异失败时保留原样，用户可手动重开
      }
    });

  return { stageHunk };
}

import { showToast } from "../../../app/store";
import { t } from "../../../i18n";
import { gitCommitDetail, gitDiffStructured, gitFetch, type Commit } from "../../../ipc";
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
  };
  setSheet(state);
}

async function loadCommit(target: string, commit: Commit): Promise<void> {
  setSheet({ kind: "commit", detail: await gitCommitDetail(target, commit.hash) });
}

async function loadCommitFile(
  target: string,
  detail: CommitSheetState["detail"],
  path: string,
): Promise<void> {
  const diff = await gitDiffStructured(target, path, false, detail.hash);
  const next: DiffSheetState = {
    kind: "diff",
    diff,
    title: path,
    subtitle: detail.hash.slice(0, 7),
    back: detail,
  };
  setSheet(next);
}

function reportFailure(error: unknown): void {
  showToast(t("toast.gitFailed", { reason: errorText(error) }));
}

/** 抽屉：看 diff、看单次提交、从提交里再点进某个文件。 */
export function createSheetActions(root: () => string | null) {
  const openDiff = (file: string, staged: boolean): void => {
    const target = root();
    if (target) void loadDiff(target, file, staged).catch(reportFailure);
  };

  const openCommit = (commit: Commit): void => {
    const target = root();
    if (target) void loadCommit(target, commit).catch(reportFailure);
  };

  const openCommitFile = (path: string): void => {
    const state = sheet();
    const target = root();
    if (state?.kind === "commit" && target) {
      void loadCommitFile(target, state.detail, path).catch(reportFailure);
    }
  };

  const backToCommit = (): void => {
    const state = sheet();
    if (state?.kind === "diff" && state.back) {
      const back: CommitSheetState = { kind: "commit", detail: state.back };
      setSheet(back);
    }
  };

  return { openDiff, openCommit, openCommitFile, backToCommit, closeSheet: () => setSheet(null) };
}

/** 远端动作：M0 只有获取，拉取 / 推送 / 同步在 M2 补齐。 */
export function createRemoteActions(root: () => string | null) {
  const fetch = (): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      reportOutcome("fetch", await gitFetch(target, null, true), {
        success: t("git.fetched"),
      });
    });

  return { fetch };
}

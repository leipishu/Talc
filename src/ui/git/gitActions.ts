import { gitCommitDetail, gitDiffStructured, type Commit } from "../../ipc";
import { t } from "../../i18n";
import type { CommitSheetState, DiffSheetState } from "./DiffView";
import type { GitDeps, Runner } from "./gitRun";

/** 一次 diff 请求的参数。凑成对象是为了不再堆六个位置参数。 */
interface DiffAsk {
  file: string | null;
  staged: boolean;
  commit: string | null;
  title: string;
  back?: CommitSheetState["detail"];
}

async function loadDiff(deps: GitDeps, ask: DiffAsk): Promise<void> {
  const root = deps.root();
  if (!root) return;
  const diff = await gitDiffStructured(root, ask.file, ask.staged, ask.commit);
  const state: DiffSheetState = {
    kind: "diff",
    diff,
    title: ask.title,
    subtitle: ask.commit
      ? ask.commit.slice(0, 7)
      : ask.staged
        ? t("git.staged")
        : t("git.unstaged"),
    back: ask.back,
  };
  deps.setSheet(state);
}

/** 抽屉：看 diff、看单次提交、从提交里再点进某个文件。 */
export function createSheetActions(deps: GitDeps, runner: Runner) {
  const { run } = runner;

  return {
    closeSheet: () => deps.setSheet(null),

    openDiff: (file: string, staged: boolean) =>
      run(() => loadDiff(deps, { file, staged, commit: null, title: file })),

    openCommit: (commit: Commit) =>
      run(async () => {
        const root = deps.root();
        if (!root) return;
        deps.setSheet({ kind: "commit", detail: await gitCommitDetail(root, commit.hash) });
      }),

    openCommitFile: (path: string) => {
      const state = deps.sheet();
      if (state?.kind !== "commit") return;
      run(() =>
        loadDiff(deps, {
          file: path,
          staged: false,
          commit: state.detail.hash,
          title: path,
          back: state.detail,
        }),
      );
    },

    backToCommit: () => {
      const state = deps.sheet();
      if (state?.kind === "diff" && state.back)
        deps.setSheet({ kind: "commit", detail: state.back });
    },
  };
}

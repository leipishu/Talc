import { confirm } from "@tauri-apps/plugin-dialog";
import { t } from "../../../i18n";
import { gitDiscard, gitStage, gitUnstage, type GitChange } from "../../../ipc";
import { logOutcome } from "../output";
import { reportOutcome } from "../outcome";
import { runGit, stagedOf, unstagedOf } from "../state";

async function apply(
  target: string,
  label: string,
  files: string[],
  stagedRow: boolean,
): Promise<void> {
  if (files.length === 0) return;
  const outcome = stagedRow ? await gitUnstage(target, files) : await gitStage(target, files);
  if (outcome.kind !== "done") {
    logOutcome(label, outcome);
    reportOutcome(label, outcome, { log: false });
  }
}

/** 暂存 / 取消暂存 / 丢弃：单文件与整组。 */
export function createChangeActions(root: () => string | null) {
  const toggle = (change: GitChange, stagedRow: boolean): void =>
    runGit(async () => {
      const target = root();
      if (target) await apply(target, stagedRow ? "unstage" : "stage", [change.path], stagedRow);
    });

  const stageAll = (): void =>
    runGit(async () => {
      const target = root();
      if (target)
        await apply(
          target,
          "stage --all",
          unstagedOf().map((c) => c.path),
          false,
        );
    });

  const unstageAll = (): void =>
    runGit(async () => {
      const target = root();
      if (target)
        await apply(
          target,
          "unstage --all",
          stagedOf().map((c) => c.path),
          true,
        );
    });

  const discard = (change: GitChange): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const ok = await confirm(t("git.discardAsk"), { title: t("git.discard"), kind: "warning" });
      if (!ok) return;
      const outcome = await gitDiscard(target, [change.path]);
      if (outcome.kind !== "done") reportOutcome("discard", outcome, { silent: true });
    });

  const discardAll = (): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const files = unstagedOf().map((c) => c.path);
      if (files.length === 0) return;
      const ok = await confirm(t("git.discardAllAsk"), {
        title: t("git.discardAll"),
        kind: "warning",
      });
      if (!ok) return;
      const outcome = await gitDiscard(target, files);
      if (outcome.kind !== "done") reportOutcome("discard --all", outcome, { silent: true });
    });

  return { toggle, stageAll, unstageAll, discard, discardAll };
}

import { confirm } from "@tauri-apps/plugin-dialog";
import { t } from "../../../i18n";
import { gitDiscard, gitStage, gitUnstage, type GitChange } from "../../../ipc";
import { logOutcome } from "../output";
import { reportOutcome } from "../outcome";
import { runGit } from "../state";

/** 暂存 / 取消暂存 / 丢弃单个文件。 */
export function createChangeActions(root: () => string | null) {
  const toggle = (change: GitChange, stagedRow: boolean): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const label = stagedRow ? "unstage" : "stage";
      const outcome = stagedRow
        ? await gitUnstage(target, [change.path])
        : await gitStage(target, [change.path]);
      if (outcome.kind !== "done") {
        logOutcome(label, outcome);
        reportOutcome(label, outcome, { log: false });
      }
    });

  const discard = (change: GitChange): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const ok = await confirm(t("git.discardAsk"), {
        title: t("git.discard"),
        kind: "warning",
      });
      if (!ok) return;
      const outcome = await gitDiscard(target, [change.path]);
      if (outcome.kind !== "done") {
        logOutcome("discard", outcome);
        reportOutcome("discard", outcome, { log: false });
      }
    });

  return { toggle, discard };
}

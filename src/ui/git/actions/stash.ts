import { confirm } from "@tauri-apps/plugin-dialog";
import { t } from "../../../i18n";
import { gitStashApply, gitStashDrop, gitStashPush } from "../../../ipc";
import { reportOutcome } from "../outcome";
import { runGit } from "../state";

export function createStashActions(root: () => string | null) {
  const stashPush = (includeUntracked: boolean): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const label = includeUntracked ? "stash push -u" : "stash push";
      const outcome = await gitStashPush(target, null, includeUntracked);
      reportOutcome(label, outcome, { success: t("git.stashed") });
    });

  const stashApply = (index: number, pop: boolean): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const outcome = await gitStashApply(target, index, pop);
      reportOutcome(`stash ${pop ? "pop" : "apply"}`, outcome, {
        success: pop ? t("git.stashPopped") : t("git.stashApplied"),
      });
    });

  const stashDrop = (index: number): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const ok = await confirm(t("git.stashDropAsk", { n: index }), {
        title: t("git.stashDrop"),
        kind: "warning",
      });
      if (!ok) return;
      const outcome = await gitStashDrop(target, index);
      reportOutcome("stash drop", outcome, { success: t("git.stashDropped") });
    });

  return { stashPush, stashApply, stashDrop };
}

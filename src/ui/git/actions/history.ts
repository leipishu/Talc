import { confirm } from "@tauri-apps/plugin-dialog";
import { t } from "../../../i18n";
import { gitCheckout, gitCherryPick, gitReset, gitRevert } from "../../../ipc";
import { reportOutcome } from "../outcome";
import { runGit } from "../state";

function short(hash: string): string {
  return hash.slice(0, 7);
}

async function checkoutCommitFlow(target: string, hash: string): Promise<void> {
  const ok = await confirm(t("git.checkoutCommitAsk", { hash: short(hash) }), {
    title: t("git.checkoutCommit"),
    kind: "warning",
  });
  if (!ok) return;
  const outcome = await gitCheckout(target, hash, false);
  reportOutcome("checkout", outcome, {
    success: t("git.checkedOutCommit", { hash: short(hash) }),
  });
}

async function resetFlow(
  target: string,
  hash: string,
  mode: "soft" | "mixed" | "hard",
): Promise<void> {
  const message =
    mode === "hard"
      ? t("git.resetHardAsk", { hash: short(hash) })
      : t("git.resetAsk", { hash: short(hash) });
  const ok = await confirm(message, { title: t("git.reset"), kind: "warning" });
  if (!ok) return;
  const outcome = await gitReset(target, hash, mode);
  reportOutcome(`reset --${mode}`, outcome, {
    success: t("git.resetDone", { hash: short(hash) }),
  });
}

/** 提交级操作：检出（分离 HEAD）、拣选、还原、重置。 */
export function createHistoryActions(root: () => string | null) {
  const checkoutCommit = (hash: string): void =>
    runGit(async () => {
      const target = root();
      if (target) await checkoutCommitFlow(target, hash);
    });

  const cherryPick = (hash: string): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      reportOutcome("cherry-pick", await gitCherryPick(target, hash), {
        success: t("git.cherryPicked"),
      });
    });

  const revert = (hash: string): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      reportOutcome("revert", await gitRevert(target, hash), {
        success: t("git.reverted"),
      });
    });

  const resetTo = (hash: string, mode: "soft" | "mixed" | "hard"): void =>
    runGit(async () => {
      const target = root();
      if (target) await resetFlow(target, hash, mode);
    });

  return { checkoutCommit, cherryPick, revert, resetTo };
}

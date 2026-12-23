import { confirm } from "@tauri-apps/plugin-dialog";
import { t } from "../../../i18n";
import {
  gitCheckout,
  gitCreateBranch,
  gitMerge,
  gitOperation,
  gitRebase,
  gitResolve,
} from "../../../ipc";
import { logOutcome } from "../output";
import { isBlocked, reportOutcome } from "../outcome";
import { runGit } from "../state";

/** 合并结果 → 一句人话（后端 message 是 git 自己的摘要）。 */
function mergeToast(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes("up to date")) return t("git.mergeUpToDate");
  if (lower.includes("fast-forward")) return t("git.fastForward");
  return t("git.mergeDone");
}

export async function checkoutFlow(target: string, reference: string): Promise<void> {
  let outcome = await gitCheckout(target, reference, false);
  if (isBlocked(outcome, "git.local_changes")) {
    logOutcome("checkout", outcome);
    const ok = await confirm(`${t("git.switchBlocked")}\n${t("git.stashAndSwitch")}？`, {
      title: t("git.stashAndSwitch"),
      kind: "warning",
    });
    if (!ok) return;
    outcome = await gitCheckout(target, reference, true);
  }
  reportOutcome("checkout", outcome, { success: t("git.checkedOut", { name: reference }) });
}

export function createBranchActions(root: () => string | null) {
  const checkout = (reference: string): void =>
    runGit(async () => {
      const target = root();
      if (target) await checkoutFlow(target, reference);
    });

  const createBranch = (name: string, startPoint: string | null = null, checkout = true): void =>
    runGit(async () => {
      const target = root();
      const clean = name.trim();
      if (!target || !clean) return;
      const outcome = await gitCreateBranch(target, clean, startPoint, checkout);
      reportOutcome("branch", outcome, { success: t("git.created", { name: clean }) });
    });

  const merge = (reference: string): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const outcome = await gitMerge(target, reference);
      reportOutcome("merge", outcome, {
        success: outcome.kind === "done" ? mergeToast(outcome.message) : undefined,
      });
    });

  const operation = (action: "continue" | "abort" | "skip"): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const outcome = await gitOperation(target, action);
      reportOutcome(`operation --${action}`, outcome, {
        success: outcome.kind === "done" ? t("git.operationDone") : undefined,
      });
    });

  const rebaseTo = (onto: string): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const ok = await confirm(t("git.rebaseAsk", { name: onto }), {
        title: t("git.rebaseTo"),
        kind: "warning",
      });
      if (!ok) return;
      const outcome = await gitRebase(target, onto);
      reportOutcome("rebase", outcome, {
        success: outcome.kind === "done" ? t("git.rebased", { name: onto }) : undefined,
      });
    });

  const resolve = (path: string, side: "ours" | "theirs" | "both" | "mark"): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      reportOutcome("resolve", await gitResolve(target, path, side));
    });

  return { checkout, createBranch, merge, operation, rebaseTo, resolve };
}

import { confirm } from "@tauri-apps/plugin-dialog";
import { t } from "../../../i18n";
import { gitCreateBranch, gitDeleteBranch, gitRenameBranch, gitSetUpstream } from "../../../ipc";
import { logOutcome } from "../output";
import { isBlocked, reportOutcome } from "../outcome";
import { runGit } from "../state";

async function renameFlow(target: string, oldName: string, newName: string): Promise<void> {
  const outcome = await gitRenameBranch(target, oldName, newName);
  reportOutcome("branch -m", outcome, { success: t("git.renamed", { name: newName }) });
}

/** 删除分支：本地未合并时先确认强制删除；远程分支直接走 push --delete。 */
async function deleteFlow(target: string, name: string, remote: boolean): Promise<void> {
  let outcome = await gitDeleteBranch(target, name, remote, false);
  if (!remote && isBlocked(outcome, "git.branch_unmerged")) {
    logOutcome("branch -d", outcome);
    const ok = await confirm(t("git.forceDeleteAsk", { name }), {
      title: t("git.deleteBranch"),
      kind: "warning",
    });
    if (!ok) return;
    outcome = await gitDeleteBranch(target, name, false, true);
  }
  const success = remote
    ? t("git.remoteBranchDeleted", { name })
    : t("git.branchDeleted", { name });
  reportOutcome("branch delete", outcome, { success });
}

export function createRefActions(root: () => string | null) {
  const createBranch = (name: string, startPoint: string | null, checkout: boolean): void =>
    runGit(async () => {
      const target = root();
      const clean = name.trim();
      if (!target || !clean) return;
      const outcome = await gitCreateBranch(target, clean, startPoint, checkout);
      reportOutcome("branch", outcome, { success: t("git.created", { name: clean }) });
    });

  const renameBranch = (oldName: string, newName: string): void =>
    runGit(async () => {
      const target = root();
      if (target) await renameFlow(target, oldName, newName.trim());
    });

  const deleteBranch = (name: string, remote: boolean): void =>
    runGit(async () => {
      const target = root();
      if (target) await deleteFlow(target, name, remote);
    });

  const setUpstream = (name: string, upstream: string | null): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const outcome = await gitSetUpstream(target, name, upstream);
      const success = upstream
        ? t("git.upstreamSet", { name, upstream })
        : t("git.upstreamUnset", { name });
      reportOutcome("branch --set-upstream", outcome, { success });
    });

  return { createBranch, renameBranch, deleteBranch, setUpstream };
}

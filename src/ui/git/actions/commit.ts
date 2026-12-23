import { confirm } from "@tauri-apps/plugin-dialog";
import { t } from "../../../i18n";
import { gitCommit, gitSync, gitUndoLastCommit } from "../../../ipc";
import { rememberCommitMessage } from "../commitHistory";
import { logOutcome } from "../output";
import { isBlocked, reportOutcome } from "../outcome";
import { message, runGit, setIdentityOpen, setMessage } from "../state";
import { pushInternal } from "./remote";

export interface CommitRequest {
  amend?: boolean;
  stageAll?: boolean;
  /** 提交成功后接着做：推送到上游 / 拉取再推送 */
  then?: "push" | "sync";
}

async function commitFlow(target: string, text: string, request: CommitRequest): Promise<void> {
  const amend = request.amend === true;
  const stageAll = request.stageAll === true;
  let outcome = await gitCommit(target, text, amend, stageAll);
  if (!amend && !stageAll && isBlocked(outcome, "git.nothing_to_commit")) {
    const ok = await confirm(t("git.commitAllAsk"), {
      title: t("git.commitAll"),
      kind: "warning",
    });
    if (!ok) return;
    outcome = await gitCommit(target, text, false, true);
  }
  if (outcome.kind === "failed" && outcome.code === "git.identity_missing") {
    logOutcome("commit", outcome);
    setIdentityOpen(true);
    return;
  }
  if (
    !reportOutcome("commit", outcome, { success: request.then ? undefined : t("git.commitDone") })
  ) {
    return;
  }
  setMessage("");
  rememberCommitMessage(target, text);
  if (request.then === "push") await pushInternal(target, false, true);
  if (request.then === "sync") {
    reportOutcome("sync", await gitSync(target), { success: t("git.synced") });
  }
}

async function undoFlow(target: string): Promise<void> {
  const ok = await confirm(t("git.undoCommitAsk"), {
    title: t("git.undoCommit"),
    kind: "warning",
  });
  if (!ok) return;
  const outcome = await gitUndoLastCommit(target);
  reportOutcome("reset --soft HEAD~1", outcome, { success: t("git.undoCommitDone") });
}

export function createCommitActions(root: () => string | null) {
  const commit = (request: CommitRequest = {}): void =>
    runGit(async () => {
      const target = root();
      if (target) await commitFlow(target, message(), request);
    });

  const undoCommit = (): void =>
    runGit(async () => {
      const target = root();
      if (target) await undoFlow(target);
    });

  return { commit, undoCommit };
}

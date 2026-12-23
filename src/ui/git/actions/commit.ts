import { confirm } from "@tauri-apps/plugin-dialog";
import { t } from "../../../i18n";
import { gitCommit, gitPush } from "../../../ipc";
import { logOutcome } from "../output";
import { isBlocked, reportOutcome } from "../outcome";
import { message, runGit, setIdentityOpen, setMessage } from "../state";

async function pushInternal(target: string, force: boolean, afterCommit: boolean): Promise<void> {
  let outcome = await gitPush(target, force);
  let usedForce = force;
  if (outcome.kind === "failed" && outcome.code === "git.non_fast_forward" && !force) {
    logOutcome("push", outcome);
    const ok = await confirm(t("git.forcePushAsk"), {
      title: t("git.forcePush"),
      kind: "warning",
    });
    if (!ok) {
      reportOutcome("push", outcome, { log: false });
      return;
    }
    outcome = await gitPush(target, true);
    usedForce = true;
  }
  const success = usedForce
    ? t("git.forcePushDone")
    : afterCommit
      ? t("git.donePushed")
      : t("git.pushed");
  reportOutcome(usedForce ? "push --force-with-lease" : "push", outcome, { success });
}

/** 提交：空暂存区时询问是否暂存全部；缺身份时弹引导；可选提交后推送。 */
async function commitFlow(target: string, text: string, push: boolean): Promise<void> {
  let outcome = await gitCommit(target, text, false, false);
  if (isBlocked(outcome, "git.nothing_to_commit")) {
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
  if (!reportOutcome("commit", outcome, { success: push ? undefined : t("git.commitDone") })) {
    return;
  }
  setMessage("");
  if (push) await pushInternal(target, false, true);
}

export function createCommitActions(root: () => string | null) {
  const commit = (push: boolean): void =>
    runGit(async () => {
      const target = root();
      if (target) await commitFlow(target, message(), push);
    });

  const push = (): void =>
    runGit(async () => {
      const target = root();
      if (target) await pushInternal(target, false, false);
    });

  return { commit, push };
}

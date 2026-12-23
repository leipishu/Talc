import { confirm } from "@tauri-apps/plugin-dialog";
import { t } from "../../../i18n";
import { gitFetch, gitPull, gitPush, gitSync } from "../../../ipc";
import { logOutcome } from "../output";
import { reportOutcome } from "../outcome";
import { runGit } from "../state";

/** 推送；非快进时说明原因并询问是否强制推送（带 lease）。 */
export async function pushInternal(
  target: string,
  force: boolean,
  afterCommit: boolean,
): Promise<void> {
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

export function createRemoteActions(root: () => string | null) {
  const fetch = (): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      reportOutcome("fetch", await gitFetch(target, null, true), { success: t("git.fetched") });
    });

  const pull = (strategy: "merge" | "rebase" | "ff-only" = "merge"): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      reportOutcome(`pull --${strategy}`, await gitPull(target, strategy), {
        success: t("git.pullDone"),
      });
    });

  const push = (): void =>
    runGit(async () => {
      const target = root();
      if (target) await pushInternal(target, false, false);
    });

  const sync = (): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      reportOutcome("sync", await gitSync(target), { success: t("git.synced") });
    });

  return { fetch, pull, push, sync };
}

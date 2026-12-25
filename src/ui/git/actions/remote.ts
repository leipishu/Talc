import { confirm } from "@tauri-apps/plugin-dialog";
import { t } from "../../../i18n";
import { gitFetch, gitPull, gitPush, gitRemoteAdd, gitRemoteRemove, gitSync } from "../../../ipc";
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

/** 侧栏脚注等外部入口用的同步：与面板里的同步共用同一套结果提示与刷新。 */
export function syncRepo(root: string | null): void {
  if (!root) return;
  runGit(async () => {
    reportOutcome("sync", await gitSync(root), { success: t("git.synced") });
  });
}

export function createRemoteActions(root: () => string | null) {
  const fetch = (remote: string | null = null): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      reportOutcome("fetch", await gitFetch(target, remote, true), {
        success: t("git.fetched"),
      });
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

/** 远程增删：添加时校验非空，移除前二次确认。 */
export function createRemoteManageActions(root: () => string | null) {
  const addRemote = (name: string, url: string): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const outcome = await gitRemoteAdd(target, name.trim(), url.trim());
      reportOutcome("remote add", outcome, { success: t("git.remoteAdded", { name }) });
    });

  const removeRemote = (name: string): void =>
    runGit(async () => {
      const target = root();
      if (!target) return;
      const ok = await confirm(t("git.removeRemoteAsk", { name }), {
        title: t("git.removeRemote", { name }),
        kind: "warning",
      });
      if (!ok) return;
      const outcome = await gitRemoteRemove(target, name);
      reportOutcome("remote remove", outcome, { success: t("git.remoteRemoved", { name }) });
    });

  return { addRemote, removeRemote };
}

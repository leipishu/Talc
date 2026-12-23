import { confirm } from "@tauri-apps/plugin-dialog";
import { t } from "../../../i18n";
import { gitTagCreate, gitTagDelete, gitTagPush } from "../../../ipc";
import { reportOutcome } from "../outcome";
import { runGit } from "../state";

export function createTagActions(root: () => string | null) {
  const createTag = (name: string, target: string | null, message: string | null): void =>
    runGit(async () => {
      const dir = root();
      const clean = name.trim();
      if (!dir || !clean) return;
      const outcome = await gitTagCreate(dir, clean, target, message);
      reportOutcome("tag", outcome, { success: t("git.tagCreated", { name: clean }) });
    });

  const deleteTag = (name: string, remote: string | null = null): void =>
    runGit(async () => {
      const dir = root();
      if (!dir) return;
      if (remote === null) {
        const ok = await confirm(t("git.deleteTagAsk", { name }), {
          title: t("git.deleteTag"),
          kind: "warning",
        });
        if (!ok) return;
      }
      const outcome = await gitTagDelete(dir, name, remote);
      const success = remote ? t("git.remoteTagDeleted", { name }) : t("git.tagDeleted", { name });
      reportOutcome("tag delete", outcome, { success });
    });

  const pushTag = (name: string, remote: string | null = null): void =>
    runGit(async () => {
      const dir = root();
      if (!dir) return;
      const outcome = await gitTagPush(dir, name, remote);
      reportOutcome("tag push", outcome, { success: t("git.tagPushed", { name }) });
    });

  return { createTag, deleteTag, pushTag };
}

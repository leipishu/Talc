import { t } from "../../../i18n";
import { gitSubmoduleSync, gitSubmoduleUpdate } from "../../../ipc";
import { reportOutcome } from "../outcome";
import { runGit } from "../state";

/** 子模块：更新到父仓库记录的提交，或同步 `.gitmodules` 里的地址。 */
export function createSubmoduleActions(root: () => string | null) {
  const update = (target: string | null = null): void =>
    runGit(async () => {
      const dir = root();
      if (!dir) return;
      reportOutcome("submodule update", await gitSubmoduleUpdate(dir, target), {
        success: t("git.submoduleUpdated"),
      });
    });

  const sync = (): void =>
    runGit(async () => {
      const dir = root();
      if (!dir) return;
      reportOutcome("submodule sync", await gitSubmoduleSync(dir), {
        success: t("git.submoduleSynced"),
      });
    });

  return { submoduleUpdate: update, submoduleSync: sync };
}

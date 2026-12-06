import { enterRoute, openDoc } from "../../app/modes";
import type { ModeId } from "../../app/modes/types";
import { openWorkspaceAt } from "../../app/openWorkspace";
import { showToast } from "../../app/store";
import { forgetWorkspace, togglePin, workspaceKey, workspaces } from "../../app/workspaces";
import type { WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { latestOf } from "./data";
import type { LauncherState } from "./state";

/** 启动台上的动作。打开失败只影响这一次，不把异常抛给渲染层。 */
export function createLauncherActions(state: LauncherState) {
  const open = (entry: WorkspaceEntry) => {
    void openWorkspaceAt(entry.mode, entry.root).catch(() =>
      showToast(t("toast.openFailed", { code: "workspace" })),
    );
  };

  const pin = (entry: WorkspaceEntry) => {
    const pinned = togglePin(entry.mode, entry.root);
    showToast(
      pinned
        ? t("launcher.pinnedToast", { name: entry.name })
        : t("launcher.unpinnedToast", { name: entry.name }),
    );
  };

  const remove = (entry: WorkspaceEntry) => {
    forgetWorkspace(entry.mode, entry.root);
    showToast(t("launcher.removed", { name: entry.name }));
  };

  const newBlank = () => {
    enterRoute("simple");
    openDoc(null, "");
  };

  const move = (step: number) => {
    const list = state.order();
    if (list.length === 0) return;
    const index = list.findIndex((entry) => workspaceKey(entry) === state.selected());
    const next =
      index < 0 ? (step > 0 ? 0 : list.length - 1) : (index + step + list.length) % list.length;
    state.setSelected(workspaceKey(list[next]));
  };

  const latestOfMode = (mode: ModeId) => latestOf(workspaces(), mode);

  return { open, pin, remove, newBlank, move, latestOfMode };
}

export type LauncherActions = ReturnType<typeof createLauncherActions>;

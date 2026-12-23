import { readInto } from "../../app/document";
import { patch } from "../../app/modes/store";
import { newBlankDoc, newFor } from "../../app/newMode";
import type { ModeId } from "../../app/modes/types";
import { openWorkspaceAt, pickWorkspace } from "../../app/openWorkspace";
import { requestNotesIntent, showToast } from "../../app/store";
import { isDesktop } from "../../ipc";
import { forgetWorkspace, togglePin, workspaceKey, workspaces } from "../../app/workspaces";
import type { WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { latestOf } from "./data";
import type { LauncherState } from "./state";

function openDocument(entry: WorkspaceEntry, relativePath: string): void {
  void (async () => {
    try {
      await openWorkspaceAt(entry.mode, entry.root);
      if (entry.mode === "notes") requestNotesIntent({ kind: "note", path: relativePath });
      else if (entry.mode === "blog") await readInto(relativePath);
    } catch {
      showToast(t("launcher.pickFailed"));
    }
  })();
}

function openGraph(entry: WorkspaceEntry): void {
  void (async () => {
    try {
      await openWorkspaceAt("notes", entry.root);
      requestNotesIntent({ kind: "graph" });
    } catch {
      showToast(t("launcher.pickFailed"));
    }
  })();
}

function openGit(entry: WorkspaceEntry): void {
  void (async () => {
    try {
      await openWorkspaceAt("blog", entry.root);
      patch("blog", { tool: "changes", panelOpen: true });
    } catch {
      showToast(t("launcher.pickFailed"));
    }
  })();
}

/** 启动台上的动作。打开失败只影响这一次，不把异常抛给渲染层。 */
export function createLauncherActions(state: LauncherState) {
  const open = (entry: WorkspaceEntry) => {
    void openWorkspaceAt(entry.mode, entry.root).catch(() => showToast(t("launcher.pickFailed")));
  };
  const pick = (mode: ModeId) => {
    if (!isDesktop) {
      showToast(t("toast.noFs"));
      return;
    }
    void pickWorkspace(mode).catch(() => showToast(t("launcher.dialogFailed")));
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
  const move = (step: number) => {
    const list = state.currentOrder();
    if (list.length === 0) return;
    const index = list.findIndex((entry) => workspaceKey(entry) === state.selected());
    const next =
      index < 0 ? (step > 0 ? 0 : list.length - 1) : (index + step + list.length) % list.length;
    state.setSelected(workspaceKey(list[next]));
  };
  /** 主页卡片上的「查看详情」：切到工作区页并选中这一项。 */
  const openDetail = (entry: WorkspaceEntry) => {
    state.setSelected(workspaceKey(entry));
    state.setPage("workspaces");
  };
  return {
    open,
    openDetail,
    openDocument,
    openGraph,
    openGit,
    openDemo: (mode: ModeId) =>
      void import("../../demo/openDemo")
        .then((mod) => mod.openDemoWorkspace(mode))
        .catch(() => showToast(t("launcher.pickFailed"))),
    pick,
    pin,
    remove,
    newBlank: newBlankDoc,
    create: newFor,
    move,
    latestOfMode: (mode: ModeId) => latestOf(workspaces(), mode),
  };
}

export type LauncherActions = ReturnType<typeof createLauncherActions>;

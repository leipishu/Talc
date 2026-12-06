import { open } from "@tauri-apps/plugin-dialog";
import { t } from "../i18n";
import { isDesktop } from "../ipc";
import { enterRoute, patch } from "./modes";
import type { ModeId } from "./modes/types";
import { showToast } from "./store";
import { recordWorkspace } from "./workspaces";

/** 从启动台打开一个工作区：选目录 → 写进该模式的根 → 进入该模式。
 *
 *  三个模式的「根」不是同一个东西：博客与简单模式是会话里的 `root`，
 *  笔记是 `workspace.vault`，还要走 `openVault` 才能重建布局与索引。
 *  笔记模块整块按需加载，这里用动态 import，避免把笔记拖进首屏。 */
export async function pickWorkspace(mode: ModeId): Promise<void> {
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }
  let picked: string | string[] | null;
  try {
    picked = await open({ directory: true, multiple: false });
  } catch {
    showToast(t("toast.openFailed", { code: "dialog" }));
    return;
  }
  if (typeof picked !== "string") return;
  await openWorkspaceAt(mode, picked);
}

/** 打开一个已知路径的工作区：启动台的历史行、最近一条都走这里。 */
export async function openWorkspaceAt(mode: ModeId, root: string): Promise<void> {
  if (mode === "notes") {
    const { flushSaves, openVault } = await import("../notes/io");
    // 换库会重置标签与布局：先把攒着的改动写完，再切
    flushSaves();
    openVault(root);
    const { markOnboardingDone } = await import("../notes/onboarding/store");
    markOnboardingDone();
  } else {
    patch(mode, { root });
  }
  recordWorkspace(mode, root);
  enterRoute(mode);
}

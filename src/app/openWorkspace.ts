import { open } from "@tauri-apps/plugin-dialog";
import { switchRoot } from "./document";
import { enterRoute } from "./modes";
import type { ModeId } from "./modes/types";
import { recordWorkspace } from "./workspaces";

/** 从启动台打开一个工作区：选目录 → 写进该模式的根 → 进入该模式。
 *
 *  三个模式的「根」不是同一个东西：博客与简单模式是会话里的 `root`，换根会
 *  清掉旧根下的标签（`switchRoot`）；笔记是 `workspace.vault`，还要走
 *  `openVault` 才能重建布局与索引。
 *  笔记模块整块按需加载，这里用动态 import，避免把笔记拖进首屏。 */
export async function pickWorkspace(mode: ModeId): Promise<void> {
  const picked = await open({ directory: true, multiple: false });
  if (typeof picked !== "string") return;
  await openWorkspaceAt(mode, picked);
}

/** 打开一个已知路径的工作区：启动台的历史行、最近一条都走这里。
 *  用户取消「换根会丢掉未保存的新文档」时什么都不做，连模式都不切。 */
export async function openWorkspaceAt(mode: ModeId, root: string): Promise<void> {
  if (mode === "notes") {
    const { flushSaves, openVault } = await import("../notes/io");
    // 换库会重置标签与布局：先把攒着的改动写完，再切
    flushSaves();
    openVault(root);
    const { markOnboardingDone } = await import("../notes/onboarding/store");
    markOnboardingDone();
    recordWorkspace(mode, root);
  } else if (!(await switchRoot(mode, root))) {
    return;
  }
  enterRoute(mode);
}

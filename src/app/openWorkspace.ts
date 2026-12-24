import { open } from "@tauri-apps/plugin-dialog";
import { MARKDOWN_FILTER, switchRoot } from "./document";
import { openSimpleFile } from "./openFiles";
import { enterRoute } from "./modes";
import type { ModeId } from "./modes/types";
import { recordWorkspace } from "./workspaces";

/** 从启动台打开一个工作区：选目录 → 写进该模式的根 → 进入该模式。
 *
 *  三个模式的「单位」不是同一个东西：博客是仓库目录，笔记是库（`workspace.vault`，
 *  还要走 `openVault` 才能重建布局与索引），简单模式则是**一个文件**——所以它
 *  走的是文件选择器，而不是目录选择器。
 *  笔记模块整块按需加载，这里用动态 import，避免把笔记拖进首屏。 */
export async function pickWorkspace(mode: ModeId): Promise<void> {
  if (mode === "simple") {
    const picked = await open({
      multiple: false,
      directory: false,
      filters: [MARKDOWN_FILTER],
    });
    if (typeof picked !== "string") return;
    await openWorkspaceAt(mode, picked);
    return;
  }
  const picked = await open({ directory: true, multiple: false });
  if (typeof picked !== "string") return;
  await openWorkspaceAt(mode, picked);
}

/** 打开一个已知目标：启动台的历史行、最近一条都走这里。
 *  博客传仓库根，笔记传库根，简单模式传那一篇文件的绝对路径。
 *  用户取消「换根会丢掉未保存的新文档」时什么都不做，连模式都不切。 */
export async function openWorkspaceAt(mode: ModeId, target: string): Promise<void> {
  if (mode === "notes") {
    const { flushSaves, openVault } = await import("../notes/io");
    // 换库会重置标签与布局：先把攒着的改动写完，再切
    flushSaves();
    openVault(target);
    const { markOnboardingDone } = await import("../notes/onboarding/store");
    markOnboardingDone();
    recordWorkspace(mode, target);
    enterRoute(mode);
    return;
  }
  if (mode === "simple") {
    // 按文件打开、切模式、记历史都在这里；不动已有标签
    await openSimpleFile(target);
    return;
  }
  if (!(await switchRoot(mode, target))) return;
  enterRoute(mode);
}

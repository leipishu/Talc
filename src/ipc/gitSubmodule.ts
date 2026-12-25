import { invoke } from "@tauri-apps/api/core";
import type { GitOutcome } from "./bindings/GitOutcome";
import { requireDesktop } from "./desktop";

/** `git submodule update --init --recursive`：检出到父仓库记录的提交；`target` 指定只更新一个。 */
export async function gitSubmoduleUpdate(
  path: string,
  target: string | null = null,
): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_submodule_update", { path, target });
}

/** `git submodule sync --recursive`：把 `.gitmodules` 地址写回本地配置。 */
export async function gitSubmoduleSync(path: string): Promise<GitOutcome> {
  requireDesktop();
  return invoke<GitOutcome>("git_submodule_sync", { path });
}

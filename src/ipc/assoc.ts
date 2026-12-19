import { invoke } from "@tauri-apps/api/core";
import type { Association } from "./bindings/Association";
import { requireDesktop } from "./desktop";

export type { Association } from "./bindings/Association";

/** 读关联状态。前端不猜注册表：`registered` 与 `isDefault` 都由 Rust 判定。 */
export async function fileAssocStatus(): Promise<Association> {
  requireDesktop();
  return invoke<Association>("file_assoc_status");
}

/** 注册关联（幂等）。图标固定用打包进来的浅色那份。 */
export async function fileAssocApply(): Promise<void> {
  requireDesktop();
  await invoke("file_assoc_apply");
}

/** 打开系统「默认应用」页。Windows 10 起改默认程序只能走这里。 */
export async function openDefaultApps(): Promise<void> {
  requireDesktop();
  await invoke("file_assoc_open_settings");
}

/** 取走启动时排队的外部文件；取完队列就空，重复调用返回空数组。 */
export async function takeOpenFiles(): Promise<string[]> {
  requireDesktop();
  return invoke<string[]>("take_open_files");
}

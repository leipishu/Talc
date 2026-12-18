import { invoke } from "@tauri-apps/api/core";
import { requireDesktop } from "./desktop";
import type { AssetPrefix } from "./bindings/AssetPrefix";
import type { PreparedBlock } from "./bindings/PreparedBlock";
import type { PreparedDocument } from "./bindings/PreparedDocument";

export type { AssetPrefix, PreparedBlock, PreparedDocument };

/** 打开一篇文档的全部产物：一次往返拿到正文、指纹、图片落点与扩展块清单。 */
export async function prepareDocument(
  path: string,
  root: string,
  prefixes: readonly AssetPrefix[],
): Promise<PreparedDocument> {
  requireDesktop();
  return invoke<PreparedDocument>("prepare_document", {
    path,
    root,
    prefixes: [...prefixes],
  });
}

/** 写盘后丢掉该路径的预取缓存，下一次打开重新读盘。 */
export async function forgetDocument(path: string): Promise<void> {
  requireDesktop();
  await invoke("forget_document", { path });
}

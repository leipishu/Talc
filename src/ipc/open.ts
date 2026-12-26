import { invoke } from "@tauri-apps/api/core";
import { requireDesktop } from "./desktop";
import type { AssetPrefix } from "./bindings/AssetPrefix";
import type { PreparedBlock } from "./bindings/PreparedBlock";
import type { PreparedDocument } from "./bindings/PreparedDocument";
import type { DecodedText } from "./bindings/DecodedText";

export type { AssetPrefix, PreparedBlock, PreparedDocument, DecodedText };

/** 读正文并返回识别出的原始编码：恢复会话的标签补读时记住编码，保存按原编码写回。 */
export async function readDocumentEncoded(path: string): Promise<DecodedText> {
  requireDesktop();
  return invoke<DecodedText>("read_document_encoded", { path });
}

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

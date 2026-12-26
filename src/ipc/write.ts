import { invoke } from "@tauri-apps/api/core";
import { requireDesktop } from "./desktop";
import type { Stamp as FileStamp } from "./bindings/Stamp";

export interface WriteDocumentOptions {
  /** 给仓库根时写前在 .talc/snapshots 留快照。 */
  root?: string;
  /** 乐观并发校验：磁盘 mtime 与预期不符时拒写并报 `file.changed`。 */
  expectedMtime?: number;
  /** 文件原始编码：写盘按它写回（缺省 utf-8）。 */
  encoding?: string;
}

/** 受保护的文档写回：返回写盘后的新文件指纹（`mtime` / `size`）。 */
export async function writeDocument(
  path: string,
  content: string,
  options: WriteDocumentOptions = {},
): Promise<FileStamp> {
  requireDesktop();
  return invoke<FileStamp>("write_document", {
    path,
    content,
    root: options.root ?? null,
    expectedMtime: options.expectedMtime ?? null,
    encoding: options.encoding ?? null,
  });
}

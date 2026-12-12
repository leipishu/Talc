import { invoke } from "@tauri-apps/api/core";
import { requireDesktop } from "./desktop";
import type { AssetDir } from "./bindings/AssetDir";

/** 图片资源：落盘、复制、失败探测与落点候选。
 *
 *  单独成文件是因为 `ipc/index.ts` 已经到了 300 行上限；附件这一组
 *  本来就自成一块（写盘 + 站点静态目录），拆出来比继续往里塞清楚。 */

export type { AssetDir } from "./bindings/AssetDir";

/** 落一张附件（base64，可带 data: 前缀），返回相对库根的路径。 */
export async function saveAttachment(
  root: string,
  name: string,
  data: string,
  dir?: string,
): Promise<string> {
  requireDesktop();
  return invoke<string>("save_attachment", { root, name, data, dir });
}

/** 附件直通：字节直接进 IPC 的 raw body，不再先变 base64 再进 JSON。
 *
 *  `root` / `name` / `dir` 只能走头部，而 HTTP 头只允许 ASCII，
 *  所以中文路径先 `encodeURIComponent`，Rust 侧再解回来。
 *  命令不可用时调用方回退到 `saveAttachment`（老壳 / 老 WebView）。 */
export async function saveAttachmentRaw(
  root: string,
  name: string,
  bytes: Uint8Array,
  dir?: string,
): Promise<string> {
  requireDesktop();
  const headers: Record<string, string> = {
    "x-talc-root": encodeURIComponent(root),
    "x-talc-name": encodeURIComponent(name),
  };
  if (dir) headers["x-talc-dir"] = encodeURIComponent(dir);
  return invoke<string>("save_attachment_raw", bytes, { headers });
}

/** 把库外的图片复制进库（「浏览文件」），返回相对库根的路径。 */
export async function copyAttachment(root: string, from: string, dir?: string): Promise<string> {
  requireDesktop();
  return invoke<string>("copy_attachment", { root, from, dir });
}

/** 图片加载失败时问一句"这个文件还在不在"：返回字节数，读不到就是 null。 */
export async function assetProbe(path: string): Promise<number | null> {
  requireDesktop();
  return invoke<number | null>("asset_probe", { path });
}

/** 图片落点候选。官方目录在前，仓库里已有的静态目录在后。 */
export async function siteAssetDirs(root: string): Promise<AssetDir[]> {
  requireDesktop();
  return invoke<AssetDir[]>("site_asset_dirs", { root });
}

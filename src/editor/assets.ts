import { convertFileSrc } from "@tauri-apps/api/core";
import { isDesktop } from "../ipc/desktop";

/** 图片资源根目录（当前库根）。
 *
 *  单独成模块是为了让"设置根目录"这件事不依赖 CodeMirror：
 *  笔记模式的外壳只需要在换库时调一次，不该为了这一行把编辑器拖进首屏。 */

let assetRoot = "";

export function setAssetRoot(root: string | null): void {
  assetRoot = (root ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
}

/** 相对路径 → 可加载的地址。远程地址与 data URL 原样返回。 */
export function resolveAsset(src: string): string {
  if (/^(?:https?:|data:|blob:|asset:)/i.test(src)) return src;

  const absolute = /^(?:[a-zA-Z]:\/|\/)/.test(src) ? src : `${assetRoot}/${src}`;
  const path = absolute.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
  return isDesktop ? convertFileSrc(path) : path;
}

import { createSignal } from "solid-js";
import type { FileIconStyle } from "../ipc/assoc";

/** 文件类型图标的风格。
 *
 *  单独存而不是塞进 `settings.ts`：它描述的是"这台机器上 .md 长什么样"，
 *  和界面主题无关，也不该被「恢复默认设置」顺手改掉——重置界面偏好没有理由
 *  把用户装好的关联图标换回去。做法与 `extensions.ts` 一致。 */
const KEY = "talc.fileIcon.v1";

function load(): FileIconStyle {
  try {
    return window.localStorage.getItem(KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export const [fileIcon, setFileIcon] = createSignal<FileIconStyle>(load());

export function pickFileIcon(style: FileIconStyle): void {
  setFileIcon(style);
  try {
    window.localStorage.setItem(KEY, style);
  } catch {
    // 配额满或隐私模式：本次会话内仍然生效，下次启动回到浅色
  }
}

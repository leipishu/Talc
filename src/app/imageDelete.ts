import type { EditorView } from "@codemirror/view";
import { t } from "../i18n";
import { assetProbe, revealPath, trashPath } from "../ipc";
import { isDesktop } from "../ipc/desktop";
import { assetPathOf, isRemote, type AssetLookup } from "../editor/assets";
import { currentMode } from "./modes/store";
import { showToast } from "./store";
import { refreshVault } from "./vault";

/** 删除一张图：改正文，必要时把磁盘文件也移进回收站。
 *
 *  两件事必须分开问：远程图没有文件可删，库外绝对路径（笔记允许）也不该由
 *  这里去动别人的磁盘。只有"库内、真实存在"的文件才提供"一并删除"。 */

/** 这条引用背后的可删文件；远程、data URL、库外路径、不存在的文件都返回 null。 */
export async function deletableFile(
  root: string | null,
  src: string,
  lookup: AssetLookup = {},
): Promise<string | null> {
  if (!root || !isDesktop || isRemote(src)) return null;
  const path = assetPathOf(src, lookup);
  if (!path || !inside(root, path)) return null;
  const size = await assetProbe(path).catch(() => null);
  return size === null ? null : path;
}

function inside(root: string, path: string): boolean {
  const base = root.replace(/\\/g, "/").replace(/\/+$/, "");
  return path.replace(/\\/g, "/").startsWith(`${base}/`);
}

/** 从正文里删掉这条引用。整行只有这一张图时连行一起删——
 *  留一个空行比留一个空洞更难看。 */
function removeRange(view: EditorView, from: number, to: number): void {
  const line = view.state.doc.lineAt(from);
  if (line.text.trim() !== view.state.sliceDoc(from, to).trim()) {
    view.dispatch({ changes: { from, to } });
    return;
  }
  view.dispatch({
    changes: { from: line.from, to: Math.min(line.to + 1, view.state.doc.length) },
  });
}

export async function deleteImage(args: {
  view: EditorView;
  from: number;
  to: number;
  /** null = 只删引用（远程图、库外路径、或用户选择保留文件） */
  file: string | null;
  root: string | null;
}): Promise<void> {
  removeRange(args.view, args.from, args.to);
  args.view.focus();
  if (!args.file || !args.root) return;

  try {
    await trashPath(args.root, args.file);
  } catch {
    // 文件没删掉也不把引用塞回去：正文已经改过，撤销一步就能回来
    return;
  }
  showToast(t("image.trashed"));
  await refreshAfterRemoval();
}

/** 文件树按模式各自刷新：笔记的树挂在自己的计数器上，博客挂在 vault 资源上。
 *  动态 import 是为了不让编辑器的块把整个笔记 store 拖进来。 */
async function refreshAfterRemoval(): Promise<void> {
  if (currentMode() === "notes") {
    const { bumpFs } = await import("../notes/store/status");
    bumpFs();
    return;
  }
  refreshVault();
}

/** 在系统文件管理器里定位这张图（右键菜单用）。 */
export function revealImage(src: string, lookup: AssetLookup = {}): void {
  if (!isDesktop) return;
  const path = assetPathOf(src, lookup);
  if (path) void revealPath(path).catch(() => undefined);
}

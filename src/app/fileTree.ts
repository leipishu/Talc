import { errorText } from "../notes/errors";
import { createNote, renamePath, trashPath } from "../ipc";
import { t } from "../i18n";
import { forgetEncoding } from "../doc/encoding";
import { forgetEol } from "../doc/eol";
import { migrateFileMeta } from "../doc/fileMeta";
import { absoluteOf } from "./paths";
import { currentMode, retargetPath, sessions } from "./modes/store";
import { forgetSnapshot, rememberSnapshot, snapshotOf } from "./snapshots";
import { showToast } from "./store";
import { refreshVault } from "./vault";
import { forgetStamp } from "./watch";

/** 面板给过来的路径可能是仓库相对路径（文章库就是），落到文件系统前先补成绝对路径。 */
export function resolvePath(path: string): string {
  const id = currentMode();
  const root = id ? sessions[id].root : null;
  if (!root) return path;
  const normalized = path.replace(/\\/g, "/");
  const base = root.replace(/\\/g, "/").replace(/\/+$/, "");
  if (normalized === base || normalized.startsWith(`${base}/`)) return path;
  return absoluteOf(root, path);
}

/** 新建文件时没写扩展名就补 .md。 */
export function withMd(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "";
  return /\.[a-z0-9]+$/i.test(trimmed) ? trimmed : `${trimmed}.md`;
}

/** 在当前仓库根目录新建一个空文件，成功后刷新目录树。 */
export async function newNote(name: string): Promise<string | null> {
  const id = currentMode();
  const root = id ? sessions[id].root : null;
  if (!id || !root) {
    showToast(t("toast.noVault"));
    return null;
  }
  const file = withMd(name);
  if (!file) return null;

  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  const path = `${root}${separator}${file}`;
  try {
    await createNote(path, `# ${file.replace(/\.md$/i, "")}\n\n`);
    refreshVault();
    showToast(t("toast.created"));
    return path;
  } catch (error) {
    showToast(t("toast.createFailed", { reason: errorText(error) }));
    return null;
  }
}

/** 改名：只换最后一段，目录不动。 */
export async function renameFile(input: string, nextName: string): Promise<boolean> {
  const file = withMd(nextName);
  if (!file) return false;
  // 这个入口只做同目录改名：名称里出现路径分隔符一律拒绝，不顺手挪目录
  if (/[\\/]/.test(file)) {
    showToast(t("toast.renameBadName"));
    return false;
  }

  const from = resolvePath(input);
  const separator = from.includes("\\") ? "\\" : "/";
  const dir = from.slice(0, from.lastIndexOf(separator) + 1);
  const to = `${dir}${file}`;
  if (to === from) return true;

  try {
    await renamePath(from, to);
    // 改名要连标签上的路径一起改，否则那个标签下次保存会写到旧路径
    retargetPath(from, to);
    const snapshot = snapshotOf(from);
    if (snapshot !== undefined) {
      rememberSnapshot(to, snapshot);
      forgetSnapshot(from);
    }
    // 换行风格与原始编码跟着新路径走：漏迁会让下次保存整篇变 LF 或丢掉 BOM/GBK
    migrateFileMeta(from, to);
    forgetStamp(from);
    forgetStamp(to);
    refreshVault();
    showToast(t("toast.renamed"));
    return true;
  } catch (error) {
    showToast(t("toast.renameFailed", { reason: errorText(error) }));
    return false;
  }
}

/** 删除 = 移进仓库根的 .talc/trash，随时能捞回来。 */
export async function trashFile(input: string): Promise<void> {
  const id = currentMode();
  const root = id ? sessions[id].root : null;
  if (!root) return;

  const path = resolvePath(input);
  try {
    await trashPath(root, path);
    // 文件已经进回收站，对应标签没有继续存在的理由
    retargetPath(path, null);
    forgetSnapshot(path);
    forgetEol(path);
    forgetEncoding(path);
    forgetStamp(path);
    refreshVault();
    showToast(t("toast.trashed"));
  } catch (error) {
    showToast(t("toast.deleteFailed", { reason: errorText(error) }));
  }
}

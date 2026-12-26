import { errorText } from "../notes/errors";
import { createNote, isDesktop, readDocument, renamePath, trashPath } from "../ipc";
import { notesRename, type RenameReport } from "../ipc/notes";
import { t } from "../i18n";
import { forgetEncoding } from "../doc/encoding";
import { forgetEol, normalizeEol } from "../doc/eol";
import { migrateFileMeta } from "../doc/fileMeta";
import { absoluteOf, relativeTo } from "./paths";
import { currentMode, reloadDoc, retargetPath, samePath, sessions } from "./modes/store";
import type { ModeId } from "./modes/types";
import { dirtyRelPaths } from "./blogLinks";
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

/** 落盘改名：博客模式走索引（同一套 talc-index 顺手改写全库 [[双链]] / 相对链接），
 *  其余模式（简单模式、浏览器 demo）保持裸改名。返回索引报告，裸改名返回 null。 */
async function renameOnDisk(from: string, to: string): Promise<RenameReport | null> {
  const id = currentMode();
  const root = id ? sessions[id].root : null;
  if (!isDesktop || id !== "blog" || !root) {
    await renamePath(from, to);
    return null;
  }
  const skip = dirtyRelPaths(sessions[id].tabs, root);
  return notesRename(root, relativeTo(root, from), relativeTo(root, to), true, skip);
}

function notifyRenamed(report: RenameReport | null): void {
  if (report && report.rewritten > 0) {
    showToast(t("toast.renamedWithLinks", { count: report.rewritten }));
  } else if (report && report.skipped.length > 0) {
    showToast(t("toast.renamedSkipped", { count: report.skipped.length }));
  } else {
    showToast(t("toast.renamed"));
  }
}

/** 改名联动改写了引用：把打开着的干净标签从磁盘重读一遍，别让编辑器留着旧引用。 */
async function refreshRewrittenTabs(
  id: ModeId,
  root: string,
  files: readonly string[],
): Promise<void> {
  for (const rel of files) {
    const abs = absoluteOf(root, rel);
    const tab = sessions[id].tabs.find((item) => samePath(item.path, abs));
    if (!tab || tab.dirty) continue;
    try {
      const raw = await readDocument(abs);
      reloadDoc(abs, normalizeEol(abs, raw));
    } catch {
      // 单篇刷新失败不影响改名本身：切过去 / 重开时会重新读盘
    }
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
    const report = await renameOnDisk(from, to);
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
    const id = currentMode();
    const root = id ? sessions[id].root : null;
    if (report && root && id) await refreshRewrittenTabs(id, root, report.files);
    refreshVault();
    notifyRenamed(report);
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

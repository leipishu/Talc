import { open, save } from "@tauri-apps/plugin-dialog";
import { touchLastmod } from "../doc/frontmatter";
import { t } from "../i18n";
import { createNote, isDesktop, readDocument, renamePath, trashPath, writeDocument } from "../ipc";
import { currentMode, openDoc, patch, replaceDoc, sessions } from "./modes/store";
import { remember } from "./recent";
import { refreshGit, showToast } from "./store";
import { refreshVault } from "./vault";

const MARKDOWN = { name: "Markdown", extensions: ["md", "markdown", "mdx", "txt"] };

/** 磁盘上的最后一份内容，用来判断 lastmod 是否该动。 */
const snapshots = new Map<string, string>();

export async function openFile(): Promise<void> {
  const id = currentMode();
  if (!id) return;
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }
  const picked = await open({ multiple: false, directory: false, filters: [MARKDOWN] });
  if (typeof picked !== "string") return;

  try {
    const content = await readDocument(picked);
    snapshots.set(picked, content);
    openDoc(picked, content);
    remember(id, picked);
    showToast(t("toast.opened"));
  } catch (error) {
    showToast(t("toast.openFailed", { code: (error as { code?: string }).code ?? "unknown" }));
  }
}

export async function saveFile(): Promise<void> {
  const id = currentMode();
  if (!id) return;
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }

  let target = sessions[id].docPath;
  if (!target) {
    const picked = await save({ filters: [MARKDOWN], defaultPath: "未命名.md" });
    if (!picked) return;
    target = picked;
  }

  const current = sessions[id].text;
  const previous = snapshots.get(target) ?? current;
  const next = current === previous ? current : touchLastmod(current);

  try {
    await writeDocument(target, next);
    snapshots.set(target, next);
    if (next !== current) replaceDoc(next);
    patch(id, { docPath: target, saved: sessions[id].text, dirty: false });
    // 存盘会改 git 变更列表，也会让「未保存」标记消失
    refreshGit();
    showToast(t("toast.saved"));
  } catch (error) {
    showToast(t("toast.saveFailed", { code: (error as { code?: string }).code ?? "unknown" }));
  }
}

export async function openFolder(): Promise<void> {
  const id = currentMode();
  if (!id) return;
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }
  const picked = await open({ directory: true, multiple: false });
  if (typeof picked !== "string") return;
  remember(id, picked);
  patch(id, { root: picked });
}

/** 面板点开文件时统一走这里，避免每处各写一遍 try/catch。 */
export async function readInto(path: string): Promise<void> {
  try {
    const content = await readDocument(path);
    snapshots.set(path, content);
    openDoc(path, content);
  } catch (error) {
    showToast(t("toast.openFailed", { code: (error as { code?: string }).code ?? "unknown" }));
  }
}

/** 侧栏 / 文章库新建文件时共用的命名规则：没写扩展名就补 .md。 */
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
    showToast(t("toast.createFailed", { code: (error as { code?: string }).code ?? "unknown" }));
    return null;
  }
}

/** 改名：只换最后一段，目录不动。 */
export async function renameFile(from: string, nextName: string): Promise<boolean> {
  const file = withMd(nextName);
  if (!file) return false;

  const separator = from.includes("\\") ? "\\" : "/";
  const dir = from.slice(0, from.lastIndexOf(separator) + 1);
  const to = `${dir}${file}`;
  if (to === from) return true;

  try {
    await renamePath(from, to);
    const id = currentMode();
    if (id && sessions[id].docPath === from) patch(id, { docPath: to });
    refreshVault();
    showToast(t("toast.renamed"));
    return true;
  } catch (error) {
    showToast(t("toast.renameFailed", { code: (error as { code?: string }).code ?? "unknown" }));
    return false;
  }
}

/** 删除 = 移进仓库根的 .talc/trash，随时能捞回来。 */
export async function trashFile(path: string): Promise<void> {
  const id = currentMode();
  const root = id ? sessions[id].root : null;
  if (!root) return;

  try {
    await trashPath(root, path);
    if (id && sessions[id].docPath === path) patch(id, { docPath: null });
    refreshVault();
    showToast(t("toast.trashed"));
  } catch (error) {
    showToast(t("toast.deleteFailed", { code: (error as { code?: string }).code ?? "unknown" }));
  }
}

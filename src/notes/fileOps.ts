import { t } from "../i18n";
import { showToast } from "../app/store";
import { normalizeEol } from "../doc/eol";
import { codeOf } from "./errors";
import {
  baseName,
  createFolder,
  createNoteFile,
  joinPath,
  readNote,
  renameNote,
  revealNote,
  rewriteNoteLinks,
  trashNote,
} from "./fs";
import { applyDiskText } from "./editor/reload";
import { loadInto } from "./io";
import { bumpFs } from "./store/status";
import { closeTab, setTabSaved } from "./store/tabs";
import { schedulePersist, setWorkspace, workspace } from "./store/workspace";

/** 文件操作：新建、改名、移动、删除、定位、改引用。
 *
 *  与 `io.ts`（打开/读取/保存）分开是因为这两类东西的心智模型不同：
 *  那边管"一篇笔记的内容"，这边管"库里的目录结构"。 */

export async function createUntitled(dir?: string): Promise<string | null> {
  const root = workspace.vault;
  if (!root) {
    showToast(t("notes.toast.noVault"));
    return null;
  }

  const base = dir ?? root;
  const stem = t("notes.tree.newNoteName");
  for (let index = 1; index < 100; index++) {
    const name = index === 1 ? stem : `${stem} ${index}`;
    const path = joinPath(base, `${name}.md`);
    if (await exists(root, path)) continue;

    try {
      await createNoteFile(root, path, "");
      await loadInto(path);
      bumpFs();
      return path;
    } catch (error) {
      showToast(t("notes.toast.createFailed", { code: codeOf(error) }));
      return null;
    }
  }
  return null;
}

async function exists(root: string, path: string): Promise<boolean> {
  try {
    await readNote(root, path);
    return true;
  } catch {
    return false;
  }
}

/** 文件树重载。自己的写操作之后要调，窗口重新获得焦点时也要调——
 *  没有文件监听之前，这是"外面改了磁盘"唯一能被看见的时机。 */
export function refreshTree(): void {
  bumpFs();
}

/** 改名/移动之后把开着的标签指到新路径上。不重读正文——内容没变。 */
function retargetTabs(from: string, to: string): void {
  for (const tab of Object.values(workspace.tabs)) {
    const current = tab.path;
    if (!current) continue;
    if (current === from) setWorkspace("tabs", tab.id, { path: to });
    else if (current.startsWith(`${from}/`)) {
      setWorkspace("tabs", tab.id, { path: `${to}${current.slice(from.length)}` });
    }
  }
  schedulePersist();
}

/** 重命名（同目录内改名）。 */
export async function renameNoteFile(path: string, nextName: string): Promise<void> {
  const root = workspace.vault;
  const name = nextName.trim();
  if (!root || !name || name === baseName(path)) return;
  if (/[\\/]/.test(name)) {
    showToast(t("notes.toast.badName"));
    return;
  }

  const at = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  const to = at < 0 ? name : `${path.slice(0, at + 1)}${name}`;

  // 先自己查一遍重名：Rust 那边报的是 file.exists，用户看不出是哪个名字撞了
  if (await exists(root, to)) {
    showToast(t("notes.toast.nameTaken", { name }));
    return;
  }
  await moveNote(path, to);
}

/** 拖到某个目录里。目标是自己或自己的子孙时直接忽略，否则文件会被搬进自己里面。 */
export async function moveNoteFile(from: string, toDir: string): Promise<void> {
  if (!workspace.vault) return;
  if (toDir === from || toDir.startsWith(`${from}/`)) return;
  const to = joinPath(toDir, baseName(from));
  if (to === from) return;
  await moveNote(from, to);
}

async function moveNote(from: string, to: string): Promise<void> {
  const root = workspace.vault;
  if (!root) return;
  try {
    await renameNote(root, from, to);
  } catch (error) {
    showToast(t("notes.toast.renameFailed", { code: codeOf(error) }));
    return;
  }
  retargetTabs(from, to);
  bumpFs();

  // 只有笔记改名才需要改引用；移动（同目录换位置）和附件改名都不动正文
  const stemFrom = stemOf(from);
  const stemTo = stemOf(to);
  if (stemFrom && stemTo && stemFrom !== stemTo) {
    await rewriteReferences(root, stemFrom, stemTo);
  }
}

/** 去掉 `.md` 的文件名；非 markdown 返回 null。 */
function stemOf(path: string): string | null {
  const name = baseName(path);
  const match = /\.(md|markdown|mdx)$/i.exec(name);
  return match ? name.slice(0, match.index) : null;
}

/** 改名之后把全库的 `[[旧名]]` 改成新名，并刷新被改动的、正开着的标签。 */
async function rewriteReferences(root: string, from: string, to: string): Promise<void> {
  let changed: string[] = [];
  try {
    changed = await rewriteNoteLinks(root, from, to);
  } catch {
    return; // 改引用失败不该把改名本身回滚
  }
  if (changed.length === 0) return;

  for (const tab of Object.values(workspace.tabs)) {
    if (!tab.path || tab.dirty) continue;
    if (!changed.includes(relativeOf(root, tab.path))) continue;
    try {
      const text = normalizeEol(tab.path, await readNote(root, tab.path));
      setTabSaved(tab.id, text);
      applyDiskText(tab.id, text);
    } catch {
      // 读不到就留着，下一次切标签会自己补读
    }
  }

  showToast(t("notes.toast.linksUpdated", { count: changed.length }));
}

/** 库内相对路径，分隔符统一成 `/`。 */
function relativeOf(root: string, path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const base = root.replace(/\\/g, "/").replace(/\/+$/, "");
  return normalized.startsWith(`${base}/`) ? normalized.slice(base.length + 1) : normalized;
}

/** 新建文件夹：`新建文件夹`、`新建文件夹 2`…，返回路径让 UI 直接进入重命名。 */
export async function createFolderIn(dir?: string): Promise<string | null> {
  const root = workspace.vault;
  if (!root) {
    showToast(t("notes.toast.noVault"));
    return null;
  }

  const base = dir ?? root;
  const stem = t("notes.tree.newFolderName");
  for (let index = 1; index < 100; index++) {
    const name = index === 1 ? stem : `${stem} ${index}`;
    const path = joinPath(base, name);
    if (await exists(root, path)) continue;

    try {
      await createFolder(root, path);
      bumpFs();
      return path;
    } catch (error) {
      showToast(t("notes.toast.createFailed", { code: codeOf(error) }));
      return null;
    }
  }
  return null;
}

/** 在系统文件管理器里定位。 */
export async function revealNoteFile(path: string): Promise<void> {
  try {
    await revealNote(path);
  } catch (error) {
    showToast(t("notes.toast.revealFailed", { code: codeOf(error) }));
  }
}

/** 这一条路径（含它下面的文件）对应的标签全部关掉。 */
function closeTabsUnder(path: string): void {
  const doomed = Object.values(workspace.tabs)
    .filter((tab) => tab.path === path || tab.path?.startsWith(`${path}/`))
    .map((tab) => tab.id);
  for (const id of doomed) closeTab(id);
}

/** 删除 = 移进库内的 `.talc/trash/`，打开的标签一并关掉。 */
export async function trashNoteFile(path: string): Promise<void> {
  const root = workspace.vault;
  if (!root) return;

  try {
    await trashNote(root, path);
  } catch (error) {
    showToast(t("notes.toast.trashFailed", { code: codeOf(error) }));
    return;
  }

  closeTabsUnder(path);
  bumpFs();
  showToast(t("notes.toast.trashed"));
}

/** 批量删除。一条失败就停——继续删剩下的可能让用户以为"全都删掉了"。 */
export async function trashNoteFiles(paths: string[]): Promise<void> {
  const root = workspace.vault;
  if (!root || paths.length === 0) return;

  let done = 0;
  for (const path of paths) {
    try {
      await trashNote(root, path);
      closeTabsUnder(path);
      done += 1;
    } catch (error) {
      showToast(t("notes.toast.trashFailed", { code: codeOf(error) }));
      break;
    }
  }

  bumpFs();
  if (done > 0) showToast(t("notes.toast.trashedMany", { count: done }));
}

/** 批量移动：逐个走同一条改名/移动路径，失败的那条会自己 toast。 */
export async function moveNoteFiles(paths: string[], toDir: string): Promise<void> {
  for (const path of paths) await moveNoteFile(path, toDir);
}

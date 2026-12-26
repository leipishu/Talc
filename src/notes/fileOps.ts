import { t } from "../i18n";
import { pathKey, samePath } from "../app/paths";
import { showToast } from "../app/store";
import { errorText } from "./errors";
import {
  baseName,
  createFolder,
  createNoteFile,
  joinPath,
  parentOf,
  readNote,
  relativeOf,
  revealNote,
  trashNote,
} from "./fs";
import * as index from "./index/api";
import { bumpIndex } from "./index/state";
import { dirtyPaths, refreshTabs } from "./index/sync";
import { loadInto } from "./io";
import { notesConfig } from "./store/config";
import { bumpFs } from "./store/status";
import { activeTab, closeTab } from "./store/tabs";
import { schedulePersist, setWorkspace, workspace } from "./store/workspace";

/** 文件操作：新建、改名、移动、删除、定位、改引用。
 *
 *  与 `io.ts`（打开/读取/保存）分开是因为这两类东西的心智模型不同：
 *  那边管"一篇笔记的内容"，这边管"库里的目录结构"。 */

/** 新建笔记的落点：库根 / 当前笔记所在目录 / 指定目录。
 *  目录在右键菜单里给过就按给的来，默认位置只影响"没指定"的那些入口。 */
function defaultDir(root: string): string {
  const config = notesConfig();
  if (config.newNoteLocation === "current") {
    const path = activeTab()?.path;
    const parent = path ? parentOf(path) : "";
    if (parent) return parent;
  }
  if (config.newNoteLocation === "folder") {
    const dir = config.newNoteDir.trim().replace(/\\/g, "/");
    if (dir) return joinPath(root, dir);
  }
  return root;
}

/** 新建笔记：`未命名.md`、`未命名 2.md`…，挑第一个没被占用的名字。
 *
 *  `content` 拿到最终文件名后返回正文：模板里的 `{{title}}` 必须等于
 *  真正落盘的名字，先写空再改名会让标题和文件名对不上。 */
export async function createUntitled(
  dir?: string,
  content?: (stem: string) => Promise<string>,
  preferred?: string,
): Promise<string | null> {
  const root = workspace.vault;
  if (!root) {
    showToast(t("notes.toast.noVault"));
    return null;
  }

  const base = dir ?? defaultDir(root);
  // 用户在弹窗里打了名字就按他给的来；重名时加序号，不覆盖已有笔记
  const stem = (preferred?.trim() || t("notes.tree.newNoteName")).replace(/[\\/]/g, "-");
  for (let attempt = 1; attempt < 100; attempt++) {
    const name = attempt === 1 ? stem : `${stem} ${attempt}`;
    const path = joinPath(base, `${name}.md`);
    if (await exists(root, path)) continue;

    try {
      await createNoteFile(root, path, content ? await content(name) : "");
      await loadInto(path);
      bumpFs();
      bumpIndex();
      return path;
    } catch (error) {
      showToast(t("notes.toast.createFailed", { reason: errorText(error) }));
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

/** 文件树重载。自己的写操作之后要调；外部改动现在由索引事件顺带刷新，
 *  但窗口重新获得焦点时再叫一次仍然更稳。 */
export function refreshTree(): void {
  bumpFs();
}

/** 改名/移动之后把开着的标签指到新路径上。不重读正文——内容没变。 */
function retargetTabs(from: string, to: string): void {
  const fromKey = pathKey(from);
  for (const tab of Object.values(workspace.tabs)) {
    const current = tab.path;
    if (!current) continue;
    if (samePath(current, from)) setWorkspace("tabs", tab.id, { path: to });
    else if (pathKey(current).startsWith(`${fromKey}/`)) {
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

  // 只有笔记改名才需要改引用；移动（同目录换位置）和附件改名都不动正文
  const stemFrom = stemOf(from);
  const stemTo = stemOf(to);
  const updateLinks = Boolean(stemFrom && stemTo && stemFrom !== stemTo);

  try {
    const report = await index.rename(
      root,
      relativeOf(root, from),
      relativeOf(root, to),
      updateLinks,
      dirtyPaths(),
    );
    retargetTabs(from, to);
    await refreshTabs(report.files);
    bumpFs();
    bumpIndex();
    if (report.rewritten > 0) showToast(t("notes.toast.linksUpdated", { count: report.rewritten }));
    if (report.skipped.length > 0) {
      showToast(t("notes.toast.linksSkipped", { count: report.skipped.length }));
    }
  } catch (error) {
    showToast(t("notes.toast.renameFailed", { reason: errorText(error) }));
  }
}

/** 去掉 `.md` 的文件名；非 markdown 返回 null。 */
function stemOf(path: string): string | null {
  const name = baseName(path);
  const match = /\.(md|markdown|mdx)$/i.exec(name);
  return match ? name.slice(0, match.index) : null;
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
  for (let attempt = 1; attempt < 100; attempt++) {
    const name = attempt === 1 ? stem : `${stem} ${attempt}`;
    const path = joinPath(base, name);
    if (await exists(root, path)) continue;

    try {
      await createFolder(root, path);
      bumpFs();
      bumpIndex();
      return path;
    } catch (error) {
      showToast(t("notes.toast.createFailed", { reason: errorText(error) }));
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
    showToast(t("notes.toast.revealFailed", { reason: errorText(error) }));
  }
}

/** 这一条路径（含它下面的文件）对应的标签全部关掉。 */
function closeTabsUnder(path: string): void {
  const pathK = pathKey(path);
  const doomed = Object.values(workspace.tabs)
    .filter((tab) => {
      const current = tab.path;
      if (!current) return false;
      const key = pathKey(current);
      return key === pathK || key.startsWith(`${pathK}/`);
    })
    .map((tab) => tab.id);
  // 文件已经移进回收站：只关标签不写盘，否则会在原路径写出一个同名新文件
  for (const id of doomed) void closeTab(id, { save: false });
}

/** 删除 = 移进库内的 `.talc/trash/`，打开的标签一并关掉。 */
export async function trashNoteFile(path: string): Promise<void> {
  const root = workspace.vault;
  if (!root) return;

  try {
    await trashNote(root, path);
  } catch (error) {
    showToast(t("notes.toast.trashFailed", { reason: errorText(error) }));
    return;
  }

  closeTabsUnder(path);
  bumpFs();
  bumpIndex();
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
      showToast(t("notes.toast.trashFailed", { reason: errorText(error) }));
      break;
    }
  }

  bumpFs();
  bumpIndex();
  if (done > 0) showToast(t("notes.toast.trashedMany", { count: done }));
}

/** 批量移动：逐个走同一条改名/移动路径，失败的那条会自己 toast。 */
export async function moveNoteFiles(paths: string[], toDir: string): Promise<void> {
  for (const path of paths) await moveNoteFile(path, toDir);
}

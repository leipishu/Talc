import { open } from "@tauri-apps/plugin-dialog";
import {
  createDir,
  createNote,
  emptyTrash,
  isDesktop,
  listTree,
  listTrash,
  purgeTrash,
  readDocument,
  renamePath,
  restoreTrash,
  revealPath,
  saveAttachment,
  saveAttachmentRaw,
  trashPath,
  writeConflict,
} from "../ipc";
import type { TrashEntry, VaultNode } from "../ipc";
import { notesReadEncoded, notesSave, notesSnapshotRead, notesSnapshots } from "../ipc/notes";
import type { Snapshot } from "../ipc/notes";
import { recordDemoSnapshot } from "../demo/snapshots";
import {
  DEMO_ROOT,
  demoAssets,
  demoDirs,
  demoFiles,
  demoPurge,
  demoReadTrash,
  demoRename,
  demoRestore,
  demoTrash,
  demoTrashList,
  demoTree,
  isDemoVault,
} from "./demo";

/** 笔记模式的 IO 门面。
 *
 *  桌面端走 IPC；浏览器里没有后端，用一份内存示例库把界面跑起来
 *  （`pnpm dev` 是 UI 开发环境，不应该因为缺文件系统就只剩一个空白页）。
 *  上层只认这里，不直接碰 `@tauri-apps`。示例库的数据与行为在 `demo.ts`。 */

/** 笔记路径有两种口径：文件树给的是绝对路径，索引给的是库内相对路径。
 *
 *  读写磁盘只认绝对路径，统一在这里补库根。少这一层，从搜索结果、反链、
 *  快速切换点进去就会报 `file.unreadable`——它们拿到的都是索引给的相对路径。 */
export function notePath(root: string, path: string): string {
  if (isDemoVault(root)) return path;
  if (/^(?:[a-zA-Z]:[\\/]|[\\/]{2}|\/)/.test(path)) return path;
  const separator = root.includes("\\") ? "\\" : "/";
  return joinPath(root, path.replace(/[\\/]+/g, separator));
}

const MARKDOWN = { name: "Markdown", extensions: ["md", "markdown", "mdx", "txt"] };

/** 选一篇库外的笔记打开。与博客的"打开文件"同一条对话框，只是笔记里按篇处理。 */
export async function chooseNote(): Promise<string | null> {
  if (!isDesktop) return null;
  const picked = await open({ multiple: false, directory: false, filters: [MARKDOWN] });
  return typeof picked === "string" ? picked : null;
}

export async function chooseVault(): Promise<string | null> {
  if (!isDesktop) return DEMO_ROOT;
  const picked = await open({ directory: true, multiple: false });
  return typeof picked === "string" ? picked : null;
}

export async function listNotes(root: string): Promise<VaultNode[]> {
  if (isDemoVault(root)) return demoTree();
  return listTree(root, 8);
}

/** 库根的第一层。只用来判断"某个目录在不在"，所以不往下走。
 *  `list_tree` 的 depth 语义是"往下几层"，取 1 再按路径过滤更稳。 */
export async function listRoot(root: string): Promise<VaultNode[]> {
  const nodes = isDemoVault(root) ? demoTree() : await listTree(root, 1);
  return nodes.filter((node) => !node.path.includes("/"));
}

export async function readNoteEncoded(
  root: string,
  path: string,
): Promise<{ text: string; encoding: string }> {
  if (isDemoVault(root)) {
    return { text: await readNote(root, path), encoding: "utf-8" };
  }
  return notesReadEncoded(root, notePath(root, path));
}

export async function readNote(root: string, path: string): Promise<string> {
  if (isDemoVault(root)) {
    const file = [...demoFiles, ...demoAssets].find(
      (item) => item.path === path || path.endsWith(`/${item.path}`),
    );
    if (!file) throw Object.assign(new Error("demo file missing"), { code: "file.not_found" });
    return file.text;
  }
  return readDocument(notePath(root, path));
}

export async function writeNote(
  root: string,
  path: string,
  text: string,
  encoding = "utf-8",
): Promise<void> {
  if (isDemoVault(root)) {
    const file = demoFiles.find((item) => item.path === path || path.endsWith(`/${item.path}`));
    if (file) {
      recordDemoSnapshot(file.path, file.text);
      file.text = text;
    }
    return;
  }
  // 桌面端走带快照的保存：覆盖之前先在 `.talc/snapshots/` 留一份，
  // 改坏了还能退回来。这是笔记模式的安全网，博客模式仍用 `writeDocument`。
  await notesSave(root, notePath(root, path), text, encoding);
}

/** 历史版本。示例库由浏览器桥接层的内存快照仓库提供，保存前自动留一版。 */
export async function listSnapshots(root: string, path: string): Promise<Snapshot[]> {
  if (isDemoVault(root)) return notesSnapshots(DEMO_ROOT, path);
  return notesSnapshots(root, notePath(root, path));
}

export async function readSnapshot(root: string, path: string, id: number): Promise<string> {
  if (isDemoVault(root)) return notesSnapshotRead(DEMO_ROOT, path, id);
  return notesSnapshotRead(root, notePath(root, path), id);
}

export async function createNoteFile(root: string, path: string, text: string): Promise<void> {
  if (isDemoVault(root)) {
    demoFiles.push({ path, text });
    return;
  }
  await createNote(notePath(root, path), text);
}

/** 重命名/移动：`to` 已经是完整路径，调用方负责拼。 */
export async function renameNote(root: string, from: string, to: string): Promise<void> {
  if (isDemoVault(root)) {
    demoRename(from, to);
    return;
  }
  await renamePath(notePath(root, from), notePath(root, to));
}

/** 新建目录。示例库里记进 `demoDirs`，树上就能看到。 */
export async function createFolder(root: string, path: string): Promise<void> {
  if (isDemoVault(root)) {
    demoDirs.add(path);
    return;
  }
  await createDir(notePath(root, path));
}

/** 删除走回收站（`<root>/.talc/trash/`）。 */
export async function trashNote(root: string, path: string): Promise<void> {
  if (isDemoVault(root)) {
    demoTrash(path);
    return;
  }
  await trashPath(root, notePath(root, path));
}

/** 在系统文件管理器里定位。浏览器预览下没有文件管理器，静默跳过。 */
export async function revealNote(path: string): Promise<void> {
  if (!isDesktop) return;
  await revealPath(path);
}

/** 覆盖磁盘之前把磁盘版本留一份，返回备份的相对路径。示例库没有磁盘，跳过。 */
export async function backupConflict(root: string, name: string, content: string): Promise<string> {
  if (isDemoVault(root)) return "";
  return writeConflict(root, name, content);
}

/** 落一张附件。示例库没有磁盘，把 data URL 原样返回，正文里当图片源用。 */
export async function saveAttachmentFile(
  root: string,
  name: string,
  data: string,
  dir?: string,
): Promise<string> {
  if (isDemoVault(root)) return data;
  return saveAttachment(root, name, data, dir);
}

/** 直通写盘：字节直接过 IPC，不经过 base64。示例库没有磁盘，抛错让调用方回退。 */
export async function saveAttachmentBytes(
  root: string,
  name: string,
  bytes: Uint8Array,
  dir?: string,
): Promise<string> {
  if (isDemoVault(root)) throw new Error("demo vault has no disk");
  return saveAttachmentRaw(root, name, bytes, dir);
}

export async function listTrashEntries(root: string): Promise<TrashEntry[]> {
  if (isDemoVault(root)) return demoTrashList();
  return listTrash(root);
}

/** 读回收站里那一项的内容，用来在面板里预览。 */
export async function readTrashEntry(root: string, entryPath: string): Promise<string> {
  if (isDemoVault(root)) return demoReadTrash(entryPath);
  return readNote(root, entryPath);
}

export async function restoreTrashEntry(root: string, entryPath: string): Promise<void> {
  if (isDemoVault(root)) {
    demoRestore(entryPath);
    return;
  }
  await restoreTrash(root, entryPath);
}

export async function purgeTrashEntry(root: string, entryPath: string): Promise<void> {
  if (isDemoVault(root)) {
    demoPurge(entryPath);
    return;
  }
  await purgeTrash(root, entryPath);
}

export async function emptyTrashBin(root: string): Promise<void> {
  if (isDemoVault(root)) {
    for (const entry of demoTrashList()) demoPurge(entry.path);
    return;
  }
  await emptyTrash(root);
}

/** 拼路径。分隔符跟着库根走——Windows 下库根是反斜杠，混用会让
 *  "树里的路径"和"新建出来的路径"对不上，选中态和去重都会失效。 */
export function joinPath(root: string, name: string): string {
  if (isDemoVault(root)) return name;
  if (root.endsWith("/") || root.endsWith("\\")) return `${root}${name}`;
  return `${root}${root.includes("\\") ? "\\" : "/"}${name}`;
}

/** 路径的父目录；根目录下的文件返回空串。 */
export function parentOf(path: string): string {
  const at = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return at < 0 ? "" : path.slice(0, at);
}

/** 库内相对路径，分隔符统一成 `/`。索引与标签都用这个口径。 */
export function relativeOf(root: string, path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const base = root.replace(/\\/g, "/").replace(/\/+$/, "");
  return normalized.startsWith(`${base}/`) ? normalized.slice(base.length + 1) : normalized;
}

export function baseName(path: string): string {
  const at = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return at < 0 ? path : path.slice(at + 1);
}

export { DEMO_ROOT };

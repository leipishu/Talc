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
  trashPath,
  writeDocument,
} from "../ipc";
import type { TrashEntry } from "../ipc";
import type { VaultNode } from "../ipc";

/** 笔记模式的 IO 门面。
 *
 *  桌面端走 IPC；浏览器里没有后端，用一份内存示例库把界面跑起来
 *  （`pnpm dev` 是 UI 开发环境，不应该因为缺文件系统就只剩一个空白页）。
 *  上层只认这里，不直接碰 `@tauri-apps`。 */

const DEMO_ROOT = "demo://vault";

interface DemoFile {
  path: string;
  text: string;
}

const demoFiles: DemoFile[] = [
  {
    path: "开始这里.md",
    text: "# 开始这里\n\n- [ ] 写下第一条笔记\n- [ ] 用 `[[索引]]` 建立一个双链\n- [ ] 打开今日日记\n\n> 这份示例库只存在于浏览器预览里，不会写进磁盘。\n",
  },
  {
    path: "索引.md",
    text: "# 索引\n\n- [[开始这里]]\n- [[项目/设计]]\n- [[日记/2026-12-04]]\n",
  },
  {
    path: "项目/设计.md",
    text: "# 设计\n\n布局树把编辑器拆成叶子与分屏两种节点，每个叶子一组标签。\n\n## 约束\n\n1. 最多四个叶子。\n2. 切标签只换状态，不重建编辑器。\n",
  },
  {
    path: "日记/2026-12-04.md",
    text: "# 2026-12-04\n\n今天把笔记模式的外壳拆出来了。\n",
  },
];

/** 示例库里的空目录。文件表里没有条目，得单独记着，否则新建的空文件夹不会出现在树上。 */
const demoDirs = new Set<string>();

export function isDemoVault(root: string | null): boolean {
  return root === DEMO_ROOT;
}

export async function chooseVault(): Promise<string | null> {
  if (!isDesktop) return DEMO_ROOT;
  const picked = await open({ directory: true, multiple: false });
  return typeof picked === "string" ? picked : null;
}

/** 内存示例库的目录树。
 *
 *  必须和 `talc_vault::list_tree` 一样的形状：深度优先、每层目录在前文件在后、
 *  大小写不敏感排序、`depth` 是相对库根的层数。前端只按这个扁平序列渲染缩进，
 *  顺序错了整棵树就会看起来像"子文件跑到根目录去了"。 */
function demoTree(): VaultNode[] {
  const root: Dir = { dirs: new Map(), files: [] };

  for (const file of demoFiles) {
    const parts = file.path.split("/");
    let dir = root;
    let prefix = "";
    for (let index = 0; index < parts.length - 1; index++) {
      prefix = prefix ? `${prefix}/${parts[index]}` : parts[index];
      let next = dir.dirs.get(parts[index]);
      if (!next) {
        next = { dirs: new Map(), files: [] };
        dir.dirs.set(parts[index], next);
      }
      dir = next;
    }
    dir.files.push(parts[parts.length - 1]);
  }

  for (const path of demoDirs) {
    const parts = path.split("/").filter(Boolean);
    let dir = root;
    for (const name of parts) {
      let next = dir.dirs.get(name);
      if (!next) {
        next = { dirs: new Map(), files: [] };
        dir.dirs.set(name, next);
      }
      dir = next;
    }
  }

  const out: VaultNode[] = [];
  const walk = (dir: Dir, prefix: string, depth: number): void => {
    for (const name of byName([...dir.dirs.keys()])) {
      const path = prefix ? `${prefix}/${name}` : name;
      out.push({ name, path, kind: "dir", depth });
      const child = dir.dirs.get(name);
      if (child) walk(child, path, depth + 1);
    }
    for (const name of byName(dir.files)) {
      out.push({ name, path: prefix ? `${prefix}/${name}` : name, kind: "file", depth });
    }
  };
  walk(root, "", 0);
  return out;
}

interface Dir {
  dirs: Map<string, Dir>;
  files: string[];
}

function byName(names: string[]): string[] {
  return names.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

export async function listNotes(root: string): Promise<VaultNode[]> {
  if (isDemoVault(root)) return demoTree();
  return listTree(root, 8);
}

export async function readNote(root: string, path: string): Promise<string> {
  if (isDemoVault(root)) {
    const file = demoFiles.find((item) => item.path === path);
    if (!file) throw Object.assign(new Error("demo file missing"), { code: "file.not_found" });
    return file.text;
  }
  return readDocument(path);
}

export async function writeNote(root: string, path: string, text: string): Promise<void> {
  if (isDemoVault(root)) {
    const file = demoFiles.find((item) => item.path === path);
    if (file) file.text = text;
    return;
  }
  await writeDocument(path, text);
}

export async function createNoteFile(root: string, path: string, text: string): Promise<void> {
  if (isDemoVault(root)) {
    demoFiles.push({ path, text });
    return;
  }
  await createNote(path, text);
}

/** 重命名/移动：`to` 已经是完整路径，调用方负责拼。 */
export async function renameNote(root: string, from: string, to: string): Promise<void> {
  if (isDemoVault(root)) {
    demoRename(from, to);
    return;
  }
  await renamePath(from, to);
}

/** 新建目录。示例库里没有真实目录，直接当作成功。 */
export async function createFolder(root: string, path: string): Promise<void> {
  if (isDemoVault(root)) {
    demoDirs.add(path);
    return;
  }
  await createDir(path);
}

/** 在系统文件管理器里定位。浏览器预览下没有文件管理器，静默跳过。 */
export async function revealNote(path: string): Promise<void> {
  if (!isDesktop) return;
  await revealPath(path);
}

/** 删除走回收站（`<root>/.talc/trash/`），返回新位置。 */
export async function trashNote(root: string, path: string): Promise<void> {
  if (isDemoVault(root)) {
    demoTrash(path);
    return;
  }
  await trashPath(root, path);
}

export async function listTrashEntries(root: string): Promise<TrashEntry[]> {
  if (isDemoVault(root)) return demoTrashList();
  return listTrash(root);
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
    demoTrashEntries.length = 0;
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

export function baseName(path: string): string {
  const at = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return at < 0 ? path : path.slice(at + 1);
}

function demoRename(from: string, to: string): void {
  const moved = demoFiles.filter((file) => file.path === from || file.path.startsWith(`${from}/`));
  for (const file of moved) file.path = to + file.path.slice(from.length);

  for (const dir of [...demoDirs]) {
    if (dir !== from && !dir.startsWith(`${from}/`)) continue;
    demoDirs.delete(dir);
    demoDirs.add(to + dir.slice(from.length));
  }
}

interface DemoTrash extends TrashEntry {
  files: DemoFile[];
  dirs: string[];
}

/** 示例库的回收站：删掉的文件连正文一起存着，恢复时原样放回去。 */
const demoTrashEntries: DemoTrash[] = [];

function demoTrash(path: string): void {
  const dirs = [...demoDirs].filter((dir) => dir === path || dir.startsWith(`${path}/`));
  for (const dir of dirs) demoDirs.delete(dir);

  const files: DemoFile[] = [];
  for (let index = demoFiles.length - 1; index >= 0; index--) {
    const file = demoFiles[index];
    if (file && (file.path === path || file.path.startsWith(`${path}/`))) {
      files.push(file);
      demoFiles.splice(index, 1);
    }
  }

  const at = Math.floor(Date.now() / 1000);
  const name = baseName(path);
  demoTrashEntries.unshift({
    path: `${at}-${name}`,
    name,
    original: path,
    deletedAt: at,
    size: files.reduce((sum, file) => sum + file.text.length, 0),
    files,
    dirs,
  });
}

function demoTrashList(): TrashEntry[] {
  return demoTrashEntries.map((entry) => ({
    path: entry.path,
    name: entry.name,
    original: entry.original,
    deletedAt: entry.deletedAt,
    size: entry.size,
  }));
}

function demoRestore(entryPath: string): void {
  const index = demoTrashEntries.findIndex((entry) => entry.path === entryPath);
  const entry = demoTrashEntries[index];
  if (!entry) return;
  demoTrashEntries.splice(index, 1);
  for (const dir of entry.dirs) demoDirs.add(dir);
  for (const file of entry.files) demoFiles.push(file);
}

function demoPurge(entryPath: string): void {
  const index = demoTrashEntries.findIndex((entry) => entry.path === entryPath);
  if (index >= 0) demoTrashEntries.splice(index, 1);
}

export { DEMO_ROOT };

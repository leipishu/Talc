import { open } from "@tauri-apps/plugin-dialog";
import { createNote, isDesktop, listTree, readDocument, writeDocument } from "../ipc";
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

export function joinPath(root: string, name: string): string {
  if (isDemoVault(root)) return name;
  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  return `${root}${separator}${name}`;
}

export { DEMO_ROOT };

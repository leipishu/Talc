import type { TrashEntry, VaultNode } from "../ipc";

/** 内存示例库：浏览器里没有文件系统，靠它把界面完整跑起来。
 *
 *  单独成模块是因为它既是数据（四篇示例笔记）也是行为（目录树、回收站、改名、
 *  改引用）——混在 IO 门面里会让那个文件同时承担"真实磁盘"和"假装磁盘"两件事。 */

export const DEMO_ROOT = "demo://vault";

export interface DemoFile {
  path: string;
  text: string;
}

export const demoFiles: DemoFile[] = [
  {
    path: "开始这里.md",
    text: "# 开始这里\n\n- [ ] 写下第一条笔记\n- [ ] 用 [[索引]] 建立一个双链\n- [ ] 打开今日日记\n\n#示例\n\n> 这份示例库只存在于浏览器预览里，不会写进磁盘。\n",
  },
  {
    path: "索引.md",
    text: "# 索引\n\n- [[开始这里]]\n- [[项目/设计]]\n- [[日记/2026-12-04]]\n",
  },
  {
    path: "项目/设计.md",
    text: "# 设计\n\n布局树把编辑器拆成叶子与分屏两种节点，每个叶子一组标签。 ^rule1\n\n#项目/设计\n\n## 约束\n\n1. 最多四个叶子。\n2. 切标签只换状态，不重建编辑器。\n",
  },
  {
    path: "嵌入.md",
    text:
      "# 嵌入\n\n" +
      "整篇笔记：\n\n![[项目/设计]]\n\n" +
      "只要一节：\n\n![[项目/设计#约束]]\n\n" +
      "只要一块：\n\n![[项目/设计#^rule1]]\n\n" +
      "同一篇的另一个小节：\n\n![[#这一篇]]\n\n" +
      "找不到的：\n\n![[不存在的笔记]]\n\n" +
      "## 这一篇\n\n被同一篇笔记的另一个小节嵌进来，不是循环。\n",
  },
  {
    path: "日记/2026-12-04.md",
    text: "# 2026-12-04\n\n今天把笔记模式的外壳拆出来了。\n",
  },
];

/** 示例库里的空目录。文件表里没有条目，得单独记着，否则新建的空文件夹不会出现在树上。 */
export const demoDirs = new Set<string>();

export function isDemoVault(root: string | null): boolean {
  return root === DEMO_ROOT;
}

function byName(names: string[]): string[] {
  return names.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

interface Dir {
  dirs: Map<string, Dir>;
  files: string[];
}

function ensureDir(root: Dir, path: string): void {
  let dir = root;
  for (const name of path.split("/").filter(Boolean)) {
    let next = dir.dirs.get(name);
    if (!next) {
      next = { dirs: new Map(), files: [] };
      dir.dirs.set(name, next);
    }
    dir = next;
  }
}

/** 内存示例库的目录树。
 *
 *  必须和 `talc_vault::list_tree` 一样的形状：深度优先、每层目录在前文件在后、
 *  大小写不敏感排序、`depth` 是相对库根的层数。前端只按这个扁平序列渲染缩进，
 *  顺序错了整棵树就会看起来像"子文件跑到根目录去了"。 */
export function demoTree(): VaultNode[] {
  const root: Dir = { dirs: new Map(), files: [] };

  for (const file of demoFiles) {
    const parts = file.path.split("/");
    ensureDir(root, parts.slice(0, -1).join("/"));
    let dir = root;
    for (const name of parts.slice(0, -1)) dir = dir.dirs.get(name) ?? dir;
    dir.files.push(parts[parts.length - 1]);
  }
  for (const path of demoDirs) ensureDir(root, path);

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

export function demoRename(from: string, to: string): void {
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

export function demoTrash(path: string): void {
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
  const name = path.slice(path.lastIndexOf("/") + 1);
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

export function demoTrashList(): TrashEntry[] {
  return demoTrashEntries.map((entry) => ({
    path: entry.path,
    name: entry.name,
    original: entry.original,
    deletedAt: entry.deletedAt,
    size: entry.size,
  }));
}

export function demoRestore(entryPath: string): void {
  const index = demoTrashEntries.findIndex((entry) => entry.path === entryPath);
  const entry = demoTrashEntries[index];
  if (!entry) return;
  demoTrashEntries.splice(index, 1);
  for (const dir of entry.dirs) demoDirs.add(dir);
  for (const file of entry.files) demoFiles.push(file);
}

/** 回收站里那一项的正文（示例库：把当时删掉的文件拼起来）。 */
export function demoReadTrash(entryPath: string): string {
  const entry = demoTrashEntries.find((item) => item.path === entryPath);
  if (!entry) return "";
  if (entry.files.length === 1) return entry.files[0]?.text ?? "";
  return entry.files.map((file) => `── ${file.path} ──\n${file.text}`).join("\n");
}

export function demoPurge(entryPath: string): void {
  const index = demoTrashEntries.findIndex((entry) => entry.path === entryPath);
  if (index >= 0) demoTrashEntries.splice(index, 1);
}

/** 与 Rust 侧 `replace_links` 同一套规则：`[[x]]`、`[[x|别名]]`、`[[x#标题]]`。 */
function replaceWikiLinks(text: string, from: string, to: string): { text: string; hits: number } {
  let out = "";
  let rest = text;
  let hits = 0;

  for (;;) {
    const start = rest.indexOf("[[");
    if (start < 0) break;
    out += rest.slice(0, start);

    const after = rest.slice(start + 2);
    const end = after.indexOf("]]");
    if (end < 0) {
      out += rest.slice(start);
      return { text: out, hits };
    }

    const inner = after.slice(0, end);
    const split = inner.search(/[|#]/);
    const target = split < 0 ? inner : inner.slice(0, split);

    if (target.trim() === from) {
      out += `[[${to}${split < 0 ? "" : inner.slice(split)}]]`;
      hits += 1;
    } else {
      out += rest.slice(start, start + 2 + end + 2);
    }
    rest = after.slice(end + 2);
  }

  return { text: out + rest, hits };
}

export function demoRewriteLinks(from: string, to: string): string[] {
  const changed: string[] = [];
  for (const file of demoFiles) {
    const result = replaceWikiLinks(file.text, from, to);
    if (result.hits > 0) {
      file.text = result.text;
      changed.push(file.path);
    }
  }
  return changed;
}

import type { TrashEntry, VaultNode } from "../ipc";

/** 内存示例库：浏览器里没有文件系统，靠它把界面完整跑起来。
 *
 *  正文由浏览器演示引导层（`src/demo/seedEnv.ts`）在启动时动态注入，
 *  这里保持数据与行为、不静态引入几十篇 Markdown——否则 NotesApp 首屏闭包会背上全部示例正文。
 *  图片附件单独放 `demoAssets`，不进示例索引与图谱。 */

export const DEMO_ROOT = "demo://vault";

export interface DemoFile {
  path: string;
  text: string;
}

export const demoFiles: DemoFile[] = [];

export const demoAssets: DemoFile[] = [];

/** 由演示引导层填充初始示例库；不清空已有条目（幂等调用用）。 */
export function seedDemoFiles(notes: DemoFile[], assets: DemoFile[]): void {
  if (demoFiles.length === 0) {
    for (const file of notes) demoFiles.push({ ...file });
  }
  if (demoAssets.length === 0) {
    for (const file of assets) demoAssets.push({ ...file });
  }
}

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

  for (const file of [...demoFiles, ...demoAssets]) {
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
  for (const list of [demoFiles, demoAssets]) {
    const moved = list.filter((file) => file.path === from || file.path.startsWith(`${from}/`));
    for (const file of moved) file.path = to + file.path.slice(from.length);
  }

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

function takeMatching(list: DemoFile[], path: string): DemoFile[] {
  const taken: DemoFile[] = [];
  for (let index = list.length - 1; index >= 0; index--) {
    const file = list[index];
    if (file && (file.path === path || file.path.startsWith(`${path}/`))) {
      taken.push(file);
      list.splice(index, 1);
    }
  }
  return taken;
}

/** 示例库的回收站：预置一条已删除的旧选题草稿，删掉的内容也连正文一起存着。 */
const demoTrashEntries: DemoTrash[] = [
  (() => {
    const at = Math.floor(Date.now() / 1000) - 3 * 86400;
    const text =
      "# 选题备忘（旧）\n\n想过写一篇《共享单车停放点与城市转角》，后来发现调研面太大，拆进了 [[项目/城市系列专栏]]。\n\n- 旧数据口径需要重新核对\n- 保留这份草稿只为备查，正式用 [[城市/潮汐式通勤]] 里的版本\n";
    return {
      path: `${at}-旧选题备忘.md`,
      name: "旧选题备忘.md",
      original: "项目/旧选题备忘.md",
      deletedAt: at,
      size: text.length,
      files: [{ path: "项目/旧选题备忘.md", text }],
      dirs: [],
    };
  })(),
];

export function demoTrash(path: string): void {
  const dirs = [...demoDirs].filter((dir) => dir === path || dir.startsWith(`${path}/`));
  for (const dir of dirs) demoDirs.delete(dir);

  const files = [...takeMatching(demoFiles, path), ...takeMatching(demoAssets, path)];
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
  for (const file of entry.files) {
    if (/\.(?:md|markdown|mdx)$/i.test(file.path)) demoFiles.push(file);
    else demoAssets.push(file);
  }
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

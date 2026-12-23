import type { TrashEntry, VaultNode } from "../ipc";
import { baseName, canonPath, dirName, joinPath, relFromRoot } from "./paths";

const files = new Map<string, string>();
const baselines = new Map<string, string>();
const stamps = new Map<string, { mtime: number; size: number }>();
let stampTick = 1700000000000;

const SKIP_NAMES = new Set([".git", ".talc", "node_modules", ".obsidian"]);

export function seedVfsFile(absPath: string, text: string, baselineText?: string): void {
  const key = canonPath(absPath);
  files.set(key, text);
  baselines.set(key, baselineText ?? text);
  stamps.set(key, { mtime: stampTick, size: text.length });
}

export function listVfsKeys(): string[] {
  return [...files.keys()];
}

export function readVfs(path: string): string | null {
  const key = canonPath(path);
  return files.get(key) ?? null;
}

export function readVfsInRoot(root: string, inputPath: string): string | null {
  const direct = readVfs(inputPath);
  if (direct !== null) return direct;
  return readVfs(joinPath(root, inputPath));
}

export function existsVfs(path: string): boolean {
  const key = canonPath(path);
  if (files.has(key)) return true;
  const prefix = `${key}/`;
  for (const fileKey of files.keys()) {
    if (fileKey.startsWith(prefix)) return true;
  }
  return false;
}

export function writeVfs(path: string, text: string): void {
  const key = canonPath(path);
  files.set(key, text);
  stampTick += 1000;
  stamps.set(key, { mtime: stampTick, size: text.length });
}

export function stampOf(path: string): { mtime: number; size: number } | null {
  return stamps.get(canonPath(path)) ?? null;
}

export function baselineOf(path: string): string | null {
  return baselines.get(canonPath(path)) ?? null;
}

export function updateBaseline(path: string): void {
  const key = canonPath(path);
  const text = files.get(key);
  if (text !== undefined) baselines.set(key, text);
}

export function renameVfs(from: string, to: string): string[] {
  const fromKey = canonPath(from);
  const toKey = canonPath(to);
  const moved: string[] = [];
  for (const [key, text] of [...files.entries()]) {
    if (key !== fromKey && !key.startsWith(`${fromKey}/`)) continue;
    const nextKey = `${toKey}${key.slice(fromKey.length)}`;
    files.delete(key);
    baselines.delete(key);
    files.set(nextKey, text);
    baselines.set(nextKey, text);
    stamps.set(nextKey, { mtime: Date.now(), size: text.length });
    moved.push(nextKey);
  }
  return moved;
}

interface VfsTrashItem extends TrashEntry {
  contents: { path: string; text: string }[];
}

const dirMarks = new Set<string>();
const trashBins = new Map<string, VfsTrashItem[]>();

export function createDirMark(path: string): void {
  dirMarks.add(canonPath(path));
}

function binFor(root: string): VfsTrashItem[] {
  const key = canonPath(root);
  const existing = trashBins.get(key);
  if (existing) return existing;
  const made: VfsTrashItem[] = [];
  trashBins.set(key, made);
  return made;
}

export function putTrashItem(
  root: string,
  path: string,
  contents: { path: string; text: string }[],
): string {
  const at = Math.floor(Date.now() / 1000);
  const rel = contents[0]?.path ?? relFromRoot(root, path);
  const name = baseName(rel);
  const item: VfsTrashItem = {
    path: `${at}-${name}`,
    name,
    original: rel,
    deletedAt: at,
    size: contents.reduce((sum, f) => sum + f.text.length, 0),
    contents,
  };
  binFor(root).unshift(item);
  return joinPath(joinPath(root, ".talc/trash"), item.path);
}

export function listTrashBin(root: string): TrashEntry[] {
  return binFor(root).map(({ path, name, original, deletedAt, size }) => ({
    path,
    name,
    original,
    deletedAt,
    size,
  }));
}

export function readTrashBinContent(root: string, entryPath: string): string {
  const item = binFor(root).find(
    (row) => row.path === entryPath || row.name === baseName(entryPath),
  );
  if (!item) return "";
  return item.contents.map((f) => f.text).join("\n\n");
}

export function restoreTrashBin(root: string, entryPath: string): string {
  const list = binFor(root);
  const idx = list.findIndex((row) => row.path === entryPath || row.name === baseName(entryPath));
  if (idx < 0) return "";
  const [item] = list.splice(idx, 1);
  if (!item) return "";
  for (const file of item.contents) {
    writeVfs(joinPath(root, file.path), file.text);
  }
  return joinPath(root, item.original);
}

export function purgeTrashBin(root: string, entryPath?: string): void {
  if (entryPath === undefined) {
    trashBins.set(canonPath(root), []);
    return;
  }
  const list = binFor(root);
  const idx = list.findIndex((row) => row.path === entryPath || row.name === baseName(entryPath));
  if (idx >= 0) list.splice(idx, 1);
}

export function trashVfs(root: string, path: string): { path: string; text: string }[] {
  const key = canonPath(absInRootLocal(root, path));
  const removed: { path: string; text: string }[] = [];
  for (const [entryKey, text] of [...files.entries()]) {
    if (entryKey !== key && !entryKey.startsWith(`${key}/`)) continue;
    const rel = relFromRoot(root, entryKey);
    removed.push({ path: rel, text });
    files.delete(entryKey);
    stamps.delete(entryKey);
  }
  return removed;
}

function absInRootLocal(root: string, path: string): string {
  const key = canonPath(path);
  return key.startsWith(canonPath(root)) ? key : joinPath(root, path);
}

export function treeVfs(root: string, maxDepth = 4): VaultNode[] {
  const cleanRoot = canonPath(root).replace(/\/+$/, "");
  interface Node {
    name: string;
    path: string;
    rel: string;
    kind: "dir" | "file";
    children: Map<string, Node>;
  }
  const rootNode: Node = {
    name: baseName(root),
    path: cleanRoot,
    rel: "",
    kind: "dir",
    children: new Map(),
  };
  for (const key of files.keys()) {
    if (!key.startsWith(`${cleanRoot}/`)) continue;
    const rel = relFromRoot(cleanRoot, key);
    const parts = rel.split("/");
    let cursor = rootNode;
    parts.forEach((part, idx) => {
      const childRel = parts.slice(0, idx + 1).join("/");
      const isFile = idx === parts.length - 1;
      let next = cursor.children.get(part);
      if (!next) {
        next = {
          name: part,
          path: `${cleanRoot}/${childRel}`,
          rel: childRel,
          kind: isFile ? "file" : "dir",
          children: new Map(),
        };
        cursor.children.set(part, next);
      }
      cursor = next;
    });
  }
  const out: VaultNode[] = [];
  const walk = (dir: Node, depth: number): void => {
    if (depth > maxDepth) return;
    const all = [...dir.children.values()].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
    for (const item of all) {
      if (item.name === ".keep") continue;
      if (item.name.startsWith(".") && item.name !== ".gitignore") continue;
      if (SKIP_NAMES.has(item.name)) continue;
      out.push({ name: item.name, path: item.path, kind: item.kind, depth });
      if (item.kind === "dir") walk(item, depth + 1);
    }
  };
  walk(rootNode, 0);
  return out;
}

export function parentDirOfFile(absPath: string): string {
  return dirName(canonPath(absPath));
}

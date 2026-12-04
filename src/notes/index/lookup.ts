import type { NoteBrief } from "../../ipc/notes";
import { relativeOf } from "../fs";
import { workspace } from "../store/workspace";
import { briefs } from "./state";

/** 本地链接解析。与 `talc-index::resolve` 同一套顺序：
 *  相对路径 → 库根路径 → 唯一 basename → 别名 → 多义取最短。
 *
 *  为什么在前端也算一遍：编辑器里每敲一个 `[[` 都要判断"这个链接解析得到吗"，
 *  为它走一次 IPC 就变成逐键往返。列表已经整份拿回来了，本地查表更快。 */

export function dirOf(path: string): string {
  const at = path.lastIndexOf("/");
  return at < 0 ? "" : path.slice(0, at);
}

export function stem(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name.replace(/\.(md|markdown|mdx)$/i, "");
}

function joinRel(dir: string, target: string): string {
  const parts = dir.split("/").filter(Boolean);
  for (const part of target.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

interface Table {
  byPath: Map<string, string>;
  byName: Map<string, string[]>;
  byAlias: Map<string, string[]>;
  brief: Map<string, NoteBrief>;
}

function shortest(paths: string[]): string | null {
  if (paths.length === 0) return null;
  return [...paths].sort((a, b) => {
    const depth = a.split("/").length - b.split("/").length;
    if (depth !== 0) return depth;
    if (a.length !== b.length) return a.length - b.length;
    return a < b ? -1 : a > b ? 1 : 0;
  })[0];
}

/** 模块级缓存：键是 `briefs()` 的数组本身。
 *
 *  不用 `createMemo`：模块顶层没有 owner，Solid 会警告"永远不会被释放"，
 *  而且这个表只在 briefs 换新数组时才需要重建，引用相等就够判断。 */
let cached: { list: NoteBrief[]; table: Table } | null = null;

function table(): Table {
  const list = briefs();
  if (cached && cached.list === list) return cached.table;

  const byPath = new Map<string, string>();
  const byName = new Map<string, string[]>();
  const byAlias = new Map<string, string[]>();
  const brief = new Map<string, NoteBrief>();

  for (const item of list) {
    byPath.set(item.path.toLowerCase(), item.path);
    brief.set(item.path, item);

    const name = stem(item.path).toLowerCase();
    byName.set(name, [...(byName.get(name) ?? []), item.path]);

    for (const alias of item.aliases) {
      const key = alias.toLowerCase();
      byAlias.set(key, [...(byAlias.get(key) ?? []), item.path]);
    }
  }

  const built: Table = { byPath, byName, byAlias, brief };
  cached = { list, table: built };
  return built;
}

function lookupPath(map: Map<string, string>, candidate: string): string | null {
  const key = /\.(md|markdown|mdx)$/i.test(candidate) ? candidate : `${candidate}.md`;
  return map.get(key.toLowerCase()) ?? null;
}

/** 索引里的路径都是库内相对路径；调用方可能传绝对路径（标签里的 path）。 */
function rel(path: string): string {
  const root = workspace.vault;
  return root ? relativeOf(root, path) : path;
}

export function resolveTarget(from: string, target: string): string | null {
  const raw = target.trim();
  const source = rel(from);
  if (!raw) return source;

  const cleaned = raw.replace(/\\/g, "/").replace(/^\.\//, "");
  const maps = table();

  const relative = lookupPath(maps.byPath, joinRel(dirOf(source), cleaned));
  if (relative) return relative;

  const rooted = lookupPath(maps.byPath, joinRel("", cleaned));
  if (rooted) return rooted;

  const name = stem(cleaned).toLowerCase();
  const byName = maps.byName.get(name);
  if (byName) return shortest(byName);

  const byAlias = maps.byAlias.get(name);
  if (byAlias) return shortest(byAlias);

  return null;
}

export function briefOf(path: string | null): NoteBrief | null {
  if (!path) return null;
  return table().brief.get(rel(path)) ?? null;
}

export function titleOf(path: string | null): string {
  if (!path) return "";
  return briefOf(path)?.title ?? stem(rel(path));
}

/** 双链补全与快速切换共用的候选：标题、别名、路径三种入口。 */
export function suggestions(): { label: string; path: string; kind: "title" | "alias" | "path" }[] {
  const out: { label: string; path: string; kind: "title" | "alias" | "path" }[] = [];
  for (const item of briefs()) {
    out.push({ label: item.title, path: item.path, kind: "title" });
    for (const alias of item.aliases) out.push({ label: alias, path: item.path, kind: "alias" });
  }
  return out;
}

import { notePath, readNote } from "../fs";
import { indexRev } from "../index/state";
import { samePath } from "../store/tabs";
import { fsRev } from "../store/status";
import { workspace } from "../store/workspace";

/** 嵌入要读别的笔记的正文。读盘不便宜，而同一个嵌入在一次滚动里会被反复
 *  重建（装饰是整段重算的），所以按"路径 + 版本"缓存。
 *
 *  版本取索引与磁盘两个计数：保存、外部改动、重建索引都会让它变。
 *  已经打开且没在补读的标签优先用内存里的正文——刚敲的字应该立刻出现在
 *  别处的嵌入里，而不是等下一次保存。 */

interface Entry {
  text: string;
  rev: string;
}

const CACHE = new Map<string, Entry>();
const LIMIT = 240;

function rev(): string {
  return `${indexRev()}:${fsRev()}`;
}

/** 打开着的标签里的正文。补读中的标签（`stale`）不算——那时候 `text` 还是空的。 */
function openText(root: string, path: string): string | null {
  const absolute = notePath(root, path);
  for (const tab of Object.values(workspace.tabs)) {
    if (tab.kind === "image" || tab.stale) continue;
    if (samePath(tab.path, absolute)) return tab.text;
  }
  return null;
}

export async function noteText(root: string, path: string): Promise<string> {
  const live = openText(root, path);
  if (live !== null) return live;

  const key = `${root}\u0000${path}`;
  const stamp = rev();
  const hit = CACHE.get(key);
  if (hit && hit.rev === stamp) return hit.text;

  const text = await readNote(root, path);
  if (CACHE.size >= LIMIT) CACHE.clear();
  CACHE.set(key, { text, rev: stamp });
  return text;
}

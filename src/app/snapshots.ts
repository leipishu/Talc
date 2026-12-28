/** 磁盘上的最后一份内容（已归一换行），用来判断保存时 lastmod 是否该动。
 *  单独成模块，是为了让"补读会话正文"（hydrate）和"打开/保存"（document）
 *  共用同一份记录，而不互相 import 成环。 */
const snapshots = new Map<string, string>();
/** 只服务打开着的标签（关闭即删）；上限留出跨模式打开的余量，防止极端情况无限增长。 */
const SNAPSHOT_LIMIT = 32;

export function snapshotOf(path: string): string | undefined {
  const text = snapshots.get(path);
  if (text !== undefined) {
    snapshots.delete(path);
    snapshots.set(path, text);
  }
  return text;
}

export function rememberSnapshot(path: string, text: string): void {
  if (snapshots.has(path)) snapshots.delete(path);
  snapshots.set(path, text);
  while (snapshots.size > SNAPSHOT_LIMIT) {
    const oldest = snapshots.keys().next().value;
    if (oldest === undefined) break;
    snapshots.delete(oldest);
  }
}

export function forgetSnapshot(path: string | null | undefined): void {
  if (!path) return;
  snapshots.delete(path);
}

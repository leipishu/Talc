/** 磁盘上的最后一份内容（已归一换行），用来判断保存时 lastmod 是否该动。
 *  单独成模块，是为了让"补读会话正文"（hydrate）和"打开/保存"（document）
 *  共用同一份记录，而不互相 import 成环。 */
const snapshots = new Map<string, string>();

export function snapshotOf(path: string): string | undefined {
  return snapshots.get(path);
}

export function rememberSnapshot(path: string, text: string): void {
  snapshots.set(path, text);
}

export function forgetSnapshot(path: string): void {
  snapshots.delete(path);
}

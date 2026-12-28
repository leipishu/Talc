/** Map 的 LRU 维护：最近使用的键移到末尾，超出上限时从最旧的开始淘汰。
 *  纯函数工具，编辑器状态缓存（博客按模式、笔记按标签）共用。 */

/** 读取并标记为最近使用。 */
export function touchLru<K, V>(map: Map<K, V>, key: K, value: V): void {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
}

/** 超过上限时淘汰最旧的条目；`keep` 指定的键（如当前活动标签）永远保留。 */
export function trimLru<K, V>(map: Map<K, V>, max: number, keep?: K | null): void {
  if (map.size <= max) return;
  for (const key of map.keys()) {
    if (map.size <= max) break;
    if (key === keep) continue;
    map.delete(key);
  }
}

/** 只统计/淘汰满足前缀的键：博客的三种模式共用一张表，按 `模式:` 前缀各管各的上限。 */
export function trimLruPrefix<K extends string, V>(
  map: Map<K, V>,
  prefix: string,
  max: number,
  keep?: string | null,
): void {
  let count = 0;
  for (const key of map.keys()) if (key.startsWith(prefix)) count += 1;
  if (count <= max) return;
  for (const key of map.keys()) {
    if (count <= max) break;
    if (!key.startsWith(prefix) || key === keep) continue;
    map.delete(key);
    count -= 1;
  }
}

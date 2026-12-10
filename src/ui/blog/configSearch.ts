import type { ConfigEntry } from "../../ipc";

/** 搜索命中：标签、键名、当前值都算。空查询命中全部。 */
export function matches(entry: ConfigEntry, query: string, label: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === "") return true;

  const haystack = [label, entry.field.key, entry.value ?? ""].join("\n").toLowerCase();
  // 空格分开的多个词要全部命中：`url 站点` 比 `url` 更接近用户想找的东西
  return needle.split(/\s+/).every((word) => haystack.includes(word));
}

export function filterEntries(
  entries: ConfigEntry[],
  query: string,
  labelOf: (entry: ConfigEntry) => string,
): ConfigEntry[] {
  return entries.filter((entry) => matches(entry, query, labelOf(entry)));
}

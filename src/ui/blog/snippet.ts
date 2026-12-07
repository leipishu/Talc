/** 片段高亮：把查询里的裸词在片段中标出来。
 *
 *  只服务于显示，真正的匹配在 Rust 里（`talc-site::search_articles`）。
 *  两边"尽力"即可——不一致的最坏结果只是少标一处，不会影响命中与否。 */

export interface Part {
  text: string;
  hit: boolean;
}

/** 查询原文里用来高亮的词：去掉取反前缀，跳过 `key:value`（那是字段过滤）。 */
export function plainTerms(query: string): string[] {
  return query
    .split(/\s+/)
    .map((raw) => raw.replace(/^-/, ""))
    .filter((word) => word.length > 0 && !word.includes(":"))
    .map((word) => word.toLowerCase());
}

export function markParts(text: string, terms: string[]): Part[] {
  const haystack = text.toLowerCase();
  const ranges: [number, number][] = [];
  for (const term of terms) {
    let from = 0;
    while (term.length > 0) {
      const at = haystack.indexOf(term, from);
      if (at < 0) break;
      ranges.push([at, at + term.length]);
      from = at + term.length;
    }
  }
  if (ranges.length === 0) return [{ text, hit: false }];

  // 多个词可能重叠（`ru` 与 `rust`），按起点排序后合并，避免切出嵌套片段
  ranges.sort((left, right) => left[0] - right[0]);
  const out: Part[] = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start < cursor) continue;
    if (start > cursor) out.push({ text: text.slice(cursor, start), hit: false });
    out.push({ text: text.slice(start, end), hit: true });
    cursor = end;
  }
  if (cursor < text.length) out.push({ text: text.slice(cursor), hit: false });
  return out;
}

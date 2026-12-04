/** 模糊匹配：子序列命中即可，按"连续 + 词首"给分。
 *
 *  和 Obsidian 的快速切换同一档体验：输入 `sheji` 能命中 `设计`（子序列），
 *  输入 `sj` 也能；路径参与匹配，但权重低一档，避免同名文件被路径抢走。 */

export interface FuzzyHit {
  score: number;
  /** 命中的字符下标，用来在列表里加粗 */
  at: number[];
}

export function fuzzy(text: string, query: string): FuzzyHit | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return { score: 0, at: [] };

  const haystack = text.toLowerCase();
  const at: number[] = [];
  let cursor = 0;
  let score = 0;
  let last = -2;

  for (const char of needle) {
    if (char === " ") continue;
    const found = haystack.indexOf(char, cursor);
    if (found < 0) return null;

    // 连续命中比跳着命中更像"用户想找的那个"
    score += found === last + 1 ? 3 : 1;
    // 词首（开头、空格后、分隔符后）额外加分
    const prev = found > 0 ? haystack[found - 1] : "";
    if (!prev || /[\s/\\_.-]/.test(prev)) score += 2;
    // 越靠前越好
    score += Math.max(0, 4 - Math.floor(found / 8));

    at.push(found);
    last = found;
    cursor = found + 1;
  }

  // 完全相等 / 前缀命中的压过零散命中
  if (haystack === needle) score += 12;
  else if (haystack.startsWith(needle)) score += 6;

  return { score, at };
}

/** 标题 > 别名 > 路径。三个都试一遍，取最高分。 */
export function bestScore(
  title: string,
  aliases: string[],
  path: string,
  query: string,
): number | null {
  let best: number | null = null;
  const consider = (value: string, weight: number): void => {
    const hit = fuzzy(value, query);
    if (!hit) return;
    const score = hit.score * weight;
    if (best === null || score > best) best = score;
  };

  consider(title, 1);
  for (const alias of aliases) consider(alias, 0.9);
  consider(path, 0.6);
  return best;
}

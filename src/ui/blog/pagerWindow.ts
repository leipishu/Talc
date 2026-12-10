/** 省略处的占位：`pageWindow` 用它表示「中间还有几页没显示」。 */
export const GAP = -1;

/** 页码窗口：首页、末页、当前页左右各一，中间断开的用 `GAP` 顶替。
 *
 *  22 页全铺出来会挤成一条，所以只留 5–7 个位置。
 *  纯函数、不碰 Solid：分页逻辑单独可测。 */
export function pageWindow(current: number, pages: number): number[] {
  if (pages <= 0) return [];
  const wanted = [1, current - 1, current, current + 1, pages]
    .filter((page) => page >= 1 && page <= pages)
    .sort((left, right) => left - right);

  const unique = [...new Set(wanted)];
  const out: number[] = [];
  for (const [index, page] of unique.entries()) {
    const previous = unique[index - 1];
    if (previous !== undefined && page - previous > 1) out.push(GAP);
    out.push(page);
  }
  return out;
}

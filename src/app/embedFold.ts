/** 笔记嵌入的折叠状态。
 *
 *  键用语法本身（宿主文档 + 目标 + 小节），不用解析后的路径：装饰重建、
 *  切换视图、改一行别处的正文都会让 widget 重建，只有语法是稳定的。
 *  同一条语法在两处出现会一起折叠——比"记住第几个 widget"更可预期，
 *  也不会因为中间插了一行就串位。
 *
 *  会话级，不落盘：折叠是"我现在想看什么"，不是文档的一部分。 */
const FOLDED = new Set<string>();

/** 折叠按钮的字形。用 SVG 而不是 `▾`：三角字符在 12px 下各平台差异很大，
 *  有的字体干脆落成一个小圆点。`stroke="currentColor"` 跟着按钮的文字色走。 */
export function chevron(folded: boolean): string {
  const path = folded ? "M6 4l4 4-4 4" : "M4 6l4 4 4-4";
  return (
    `<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">` +
    `<path d="${path}" fill="none" stroke="currentColor" stroke-width="1.6"` +
    ` stroke-linecap="round" stroke-linejoin="round"/></svg>`
  );
}

export function embedKeyOf(
  from: string,
  target: string,
  heading: string | null,
  block: string | null,
): string {
  return `${from}::${target}#${block ? `^${block}` : (heading ?? "")}`;
}

export function isFolded(key: string): boolean {
  return FOLDED.has(key);
}

/** 切换并返回切换后的状态（true = 已折叠）。 */
export function toggleFolded(key: string): boolean {
  if (FOLDED.has(key)) {
    FOLDED.delete(key);
    return false;
  }
  FOLDED.add(key);
  // 会话级状态也不无限攒：只留最近折叠过的 200 条
  while (FOLDED.size > 200) {
    const oldest = FOLDED.values().next().value;
    if (oldest === undefined) break;
    FOLDED.delete(oldest);
  }
  return true;
}

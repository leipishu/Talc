/** 行内公式 `$…$` 的唯一识别口径。
 *
 *  预览（markdown-it 插件）与编辑器（装饰层）都要认同一段文字，两边各写一份
 *  正则迟早会漂移：预览里渲染成公式、编辑器里还是源码，或者反过来。
 *  这里只做纯字符串判断，不依赖任何解析器。
 *
 *  货币写法（`$5`、`$5.00`）不当公式：内容里没有任何字母或命令时直接放弃，
 *  宁可漏渲染也不要把价格标红。 */
export interface MathSpan {
  /** `$` 的位置 */
  from: number;
  /** 收尾 `$` 之后的位置 */
  to: number;
  tex: string;
}

/** `start` 必须指向 `$`。`end` 是扫描上界（不含）。 */
export function inlineMathAt(src: string, start: number, end: number): MathSpan | null {
  if (src.charCodeAt(start) !== 0x24) return null;
  // `$$` 是块级公式的分隔符，不在这里处理
  if (src.charCodeAt(start + 1) === 0x24) return null;

  let at = start + 1;
  while (at < end) {
    const ch = src.charCodeAt(at);
    if (ch === 0x5c) {
      at += 2;
      continue;
    }
    if (ch === 0x24) break;
    if (ch === 0x0a) return null;
    at++;
  }
  if (at >= end || at === start + 1) return null;

  const tex = src.slice(start + 1, at);
  if (/^\s|\s$/.test(tex) || /^[\d\s.,]+$/.test(tex)) return null;
  return { from: start, to: at + 1, tex };
}

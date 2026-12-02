let lastSource: string | null = null;
let lastCount = 0;

/** 中文按字、拉丁按词。一次扫描出两种计数：之前跑两遍正则，等于把全文
 *  读了两遍；页脚与属性条每次按键都要这个数，省下的就是输入延迟。 */
const WORD = /[\u4e00-\u9fa5]|[A-Za-z0-9]+/g;

/** 字数统计每次按键都会被调用（页脚、属性面板），原文没变就直接给结果。 */
export function countWords(source: string): number {
  if (source === lastSource) return lastCount;

  let count = 0;
  WORD.lastIndex = 0;
  while (WORD.test(source)) count++;

  lastSource = source;
  lastCount = count;
  return count;
}

export function readingMinutes(words: number): number {
  return Math.max(1, Math.ceil(words / 400));
}

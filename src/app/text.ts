let lastSource: string | null = null;
let lastCount = 0;

/** 字数统计每次按键都会被调用（页脚、属性面板），原文没变就直接给结果。 */
export function countWords(source: string): number {
  if (source === lastSource) return lastCount;

  const cjk = source.match(/[\u4e00-\u9fa5]/g)?.length ?? 0;
  const latin = source.match(/[A-Za-z0-9]+/g)?.length ?? 0;

  lastSource = source;
  lastCount = cjk + latin;
  return lastCount;
}

export function readingMinutes(words: number): number {
  return Math.max(1, Math.ceil(words / 400));
}

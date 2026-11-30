export function countWords(source: string): number {
  const cjk = source.match(/[\u4e00-\u9fa5]/g)?.length ?? 0;
  const latin = source.match(/[A-Za-z0-9]+/g)?.length ?? 0;
  return cjk + latin;
}

export function readingMinutes(words: number): number {
  return Math.max(1, Math.ceil(words / 400));
}

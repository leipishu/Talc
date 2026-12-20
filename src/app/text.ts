import { wordCount } from "./wordCount";

/** 改动区间：旧文本里被替换掉的 `[from, to)`，换成 `insert` 个字符。
 *  保留这个类型是为了让编辑器的镜像回调不必因为字数实现调整而改动。 */
export interface Edit {
  from: number;
  to: number;
  insert: number;
}

/** Word 口径的字数：中文按字、拉丁按词，且不计 Markdown / HTML 语法字符。
 *  统计按整段正文计算——语法树要通读全文才能正确切词，增量统计在这里不成立。 */
export function countWords(source: string): number {
  return wordCount(source);
}

export function readingMinutes(words: number): number {
  return Math.max(1, Math.ceil(words / 400));
}

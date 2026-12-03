let lastSource: string | null = null;
let lastCount = 0;

/** 中文按字、拉丁按词。一次扫描出两种计数：之前跑两遍正则，等于把全文
 *  读了两遍；页脚与属性条每次按键都要这个数，省下的就是输入延迟。 */
const WORD = /[\u4e00-\u9fa5]|[A-Za-z0-9]+/g;
/** 词内字符。增量统计要保证切口落在词边界上，否则一个词会被数成两个。 */
const IN_WORD = /[\u4e00-\u9fa5A-Za-z0-9]/;

function scan(source: string): number {
  let count = 0;
  WORD.lastIndex = 0;
  while (WORD.test(source)) count++;
  return count;
}

/** 上一版与这一版只有中间一小段不同：从两端往中间收，把改动区间夹出来。
 *  编辑器知道改动位置时可以直接传进来（`edit`），省掉从头比对的这一趟。 */
function changedSpan(
  prev: string,
  next: string,
  edit?: Edit,
): { start: number; endPrev: number; endNext: number } {
  let head: number;
  let tail = 0;

  if (edit && prev.length - (edit.to - edit.from) + edit.insert === next.length) {
    head = edit.from;
    tail = prev.length - edit.to;
  } else {
    const max = Math.min(prev.length, next.length);
    head = 0;
    while (head < max && prev.charCodeAt(head) === next.charCodeAt(head)) head++;
    while (
      tail < max - head &&
      prev.charCodeAt(prev.length - 1 - tail) === next.charCodeAt(next.length - 1 - tail)
    ) {
      tail++;
    }
  }

  // 切口两侧补到词边界：`foo|bar` 这种位置切开，两边都会多数一个词
  let start = head;
  while (start > 0 && IN_WORD.test(prev[start - 1])) start--;

  let endPrev = prev.length - tail;
  while (endPrev < prev.length && IN_WORD.test(prev[endPrev])) endPrev++;

  let endNext = next.length - tail;
  while (endNext < next.length && IN_WORD.test(next[endNext])) endNext++;

  return { start, endPrev, endNext };
}

/** 改动区间：旧文本里被替换掉的 `[from, to)`，换成 `insert` 个字符。 */
export interface Edit {
  from: number;
  to: number;
  insert: number;
}

/** 字数统计每次按键都会被调用（页脚、属性面板），原文没变就直接给结果；
 *  变了也只重数改动的那一段——长文里全文重扫要半毫秒以上，正好压在输入路径上。
 *  编辑器先带着 `edit` 调一次，页脚再拿到同一个字符串时就直接命中缓存。 */
export function countWords(source: string, edit?: Edit): number {
  if (source === lastSource) return lastCount;

  const prev = lastSource;
  lastSource = source;

  if (prev === null) {
    lastCount = scan(source);
    return lastCount;
  }

  const { start, endPrev, endNext } = changedSpan(prev, source, edit);
  // 整篇都换了就没得省，老老实实重扫
  if (start === 0 && endPrev === prev.length) {
    lastCount = scan(source);
    return lastCount;
  }

  lastCount = lastCount - scan(prev.slice(start, endPrev)) + scan(source.slice(start, endNext));
  return lastCount;
}

export function readingMinutes(words: number): number {
  return Math.max(1, Math.ceil(words / 400));
}

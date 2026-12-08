/** 选区外面是否已经包着某个行内标记。纯函数，供格式栏与右键菜单判断选中态。
 *
 *  判据与 `format.ts` 的 `wrap` 保持一致（含"外侧还贴着同一个符号就不算"那一条），
 *  否则会出现"按钮亮着、点下去却是在加标记"的错位。
 */

export interface MarkSpan {
  before: string;
  after: string;
}

export function isWrapped(doc: string, from: number, to: number, span: MarkSpan): boolean {
  const { before, after } = span;
  if (to <= from) return false;
  if (from < before.length || to + after.length > doc.length) return false;
  if (doc.slice(from - before.length, from) !== before) return false;
  if (doc.slice(to, to + after.length) !== after) return false;

  const marker = before.charAt(0);
  return (
    doc.charAt(from - before.length - 1) !== marker && doc.charAt(to + after.length) !== marker
  );
}

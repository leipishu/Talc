import type { Transaction } from "@codemirror/state";

/** 能凑出块级结构的字符：分割线要 `-`，表格要 `|` 和 `-`，VitePress 容器要 `:`，
 *  换行会让上一行"落定"，把 `---` 变成真正的分割线。 */
const BLOCK_CHARS = /[\n\-|=<>:]/;

/** 这次改动有没有可能长出新的表格 / 分割线 / 容器。
 *
 *  直观模式的块级装饰（表格、分割线、容器）是按整篇算的，每次按键重扫全文很贵；
 *  如果改动里连这些字符都没有，重扫的结论一定是"和原来一样"，可以整段跳过。
 *  普通打字走的就是这条路。 */
export function mayCreateBlock(tr: Transaction): boolean {
  let hit = false;
  tr.changes.iterChanges((from, to, _fromNew, _toNew, inserted) => {
    if (hit) return;
    const removed = tr.startState.sliceDoc(from, to);
    if (BLOCK_CHARS.test(removed) || BLOCK_CHARS.test(inserted.toString())) hit = true;
  });
  return hit;
}

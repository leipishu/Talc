/** 存盘回写与补读回填的纯计算。不碰 store、window 与 CodeMirror，方便直接测并发时序。 */

export interface TextBaseline {
  text: string;
  saved: string;
}

export interface WrittenDoc {
  path: string;
  /** 实际写到磁盘上的正文（归一换行后、可能含 touchLastmod）。 */
  text: string;
}

/** 写盘完成后的标签字段：只推进 `saved` 与路径，保留最新正文，按最新正文重算脏标记。
 *  绝不能把写盘前捕获的旧正文写回 `text`，否则 await 期间敲的字会在投影里被回滚。 */
export function savedTabFields(current: TextBaseline, written: WrittenDoc) {
  return {
    path: written.path,
    text: current.text,
    saved: written.text,
    dirty: current.text !== written.text,
    external: false,
  };
}

/** 会话投影只同步保存相关字段：不动 `text`，当前显示的正文以编辑器实时输入为准。 */
export function savedSessionFields(written: WrittenDoc) {
  return {
    docPath: written.path,
    saved: written.text,
    external: false,
  };
}

export interface SpliceSpec {
  from: number;
  to: number;
  insert: string;
}

/** `base` → `next` 的最小公共前后缀替换；两串相同返回 null。 */
export function minimalSplice(base: string, next: string): SpliceSpec | null {
  if (base === next) return null;
  const limit = Math.min(base.length, next.length);
  let head = 0;
  while (head < limit && base[head] === next[head]) head++;

  let tail = 0;
  while (tail < limit - head && base[base.length - 1 - tail] === next[next.length - 1 - tail]) {
    tail++;
  }
  return {
    from: head,
    to: base.length - tail,
    insert: next.slice(head, next.length - tail),
  };
}

export interface LastmodSpliceInput {
  /** 编辑器视图当前的完整正文。 */
  viewText: string;
  /** 保存发起时的正文。 */
  base: string;
  /** 写进磁盘的正文（含 touchLastmod）。 */
  written: string;
  /** 窗格当前显示的标签 id。 */
  currentTabId: string;
  /** 这次保存的标签 id。 */
  savedTabId: string;
}

/** 存盘回填 `lastmod` 的条件：窗格还显示着这一标签，且缓冲仍是保存前那一版。
 *  写盘期间用户又改了别处时宁可不在缓冲里回填 lastmod（磁盘已写上，下次保存再对齐），
 *  也不按旧坐标 splice 顶乱并发输入。 */
export function lastmodSpliceFor(input: LastmodSpliceInput): SpliceSpec | null {
  if (input.currentTabId !== input.savedTabId) return null;
  if (input.viewText !== input.base) return null;
  return minimalSplice(input.base, input.written);
}

/** 补读回来的磁盘文本能否直接覆盖标签：仅当标签仍是未读状态且期间没有本地改动。 */
export function canApplyHydratedText(
  tab: { stale?: boolean; dirty: boolean } | null | undefined,
): boolean {
  return Boolean(tab && tab.stale === true && !tab.dirty);
}

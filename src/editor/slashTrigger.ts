/** 斜杠菜单的触发判定与过滤规则（纯函数，不依赖 DOM / CodeMirror 视图，便于单测）。 */

/** `from` 在 `/` 之后，过滤串永远不含前导斜杠：不能写成 `/^\/…/`，否则每敲一字都会失效重查。 */
export const SLASH_VALID_FOR = /^[^\s/]*$/;

/** 合法块前缀：缩进、引用、列表、任务框的任意组合（允许嵌套）。 */
const BLOCK_PREFIX = /^\s*(?:>\s*|(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?)/;

/** `/` 之前的内容是否只是合法的块前缀（空白 / 引用 / 列表 / 任务框）。
 *  正文中间、路径或算式里的 `/` 不触发斜杠菜单。 */
export function isSlashPrefix(prefix: string): boolean {
  let rest = prefix;
  while (rest.length > 0) {
    if (/^\s*$/.test(rest)) return true;
    const match = BLOCK_PREFIX.exec(rest);
    if (!match || match[0].length === 0) return false;
    rest = rest.slice(match[0].length);
  }
  return true;
}

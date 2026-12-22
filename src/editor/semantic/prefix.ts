/** 块级前缀的解析：回车续行时，新行要带上的前缀（标题 / 引用 / 列表 / 任务）。 */

export interface PrefixInfo {
  /** 新行应带的完整前缀（已含引用与缩进）。 */
  newPrefix: string;
  /** 引用部分（`> ` 等），空列表项退出时保留。 */
  quotePart: string;
  /** 列表标记在行内的起始偏移（相对行首），无列表时为 -1。 */
  listFrom: number;
  isList: boolean;
}

const QUOTE = /^(\s*(?:>\s?)+)/;
const HEADING = /^(#{1,6}\s+)/;
const ORDERED = /^(\s*)(\d+)([.)])(\s+)(\[[ xX]\]\s+)?/;
const BULLET = /^(\s*)([-*+])(\s+)(\[[ xX]\]\s+)?/;

function listPrefix(quote: string, rest: string): { text: string; from: number; isList: boolean } {
  const ordered = ORDERED.exec(rest);
  if (ordered) {
    const [, indent, digits, delimiter, space, task] = ordered;
    const next = `${Number(digits) + 1}${delimiter}${space}${task ? "[ ] " : ""}`;
    return { text: quote + indent + next, from: quote.length + indent.length, isList: true };
  }
  const bullet = BULLET.exec(rest);
  if (bullet) {
    const [, indent, marker, space, task] = bullet;
    const next = `${marker}${space}${task ? "[ ] " : ""}`;
    return { text: quote + indent + next, from: quote.length + indent.length, isList: true };
  }
  return { text: quote, from: -1, isList: false };
}

/** 只看前缀部分（`text.slice(0, prefixLen)`），决定下一行的前缀。
 *  前缀识别不依赖语法树，列表缩进与引用嵌套按原文保留。 */
export function parsePrefix(prefix: string): PrefixInfo {
  const quote = QUOTE.exec(prefix)?.[1] ?? "";
  const rest = prefix.slice(quote.length);
  const heading = HEADING.exec(rest);
  if (heading) {
    return {
      newPrefix: quote + heading[1],
      quotePart: quote,
      listFrom: -1,
      isList: false,
    };
  }
  const list = listPrefix(quote, rest);
  return {
    newPrefix: list.text,
    quotePart: quote,
    listFrom: list.from,
    isList: list.isList,
  };
}

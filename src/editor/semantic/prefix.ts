/** 块级前缀的解析：回车续行时，新行要带上的前缀（标题 / 引用 / 列表 / 任务）。 */
import type { LineModel } from "./inline";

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

/** 行首到块级前缀结束的源码文本。 */
export function prefixOf(model: LineModel): string {
  return model.line.text.slice(0, model.prefixEnd - model.line.from);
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

/** 去掉引用前缀最外层的一个 `>`（含其后至多一个空格）。
 *  `>> ` → `> `，`> > ` → `> `，`> ` → ``。 */
function popQuote(quote: string): string {
  const at = quote.lastIndexOf(">");
  if (at < 0) return quote;
  const end = quote[at + 1] === " " ? at + 2 : at + 1;
  let rest = quote.slice(0, at) + quote.slice(end);
  if (rest.endsWith(">") && !rest.endsWith("> ")) rest += " ";
  return rest;
}

/** 空块行退出一层后，该行应保留的前缀（相对行首，用于替换整个前缀）。
 *  返回 null 表示该行不该退出（普通空行或标题），交给默认续行。
 *  - 列表（有序 / 无序 / 任务）：脱掉列表标记，保留外层 `>` 引用；
 *  - 引用（含 GitHub 提示块正文行 `> `）：脱掉最外层一个 `>`。 */
export function exitPrefix(prefix: string): string | null {
  const quote = QUOTE.exec(prefix)?.[1] ?? "";
  const rest = prefix.slice(quote.length);
  if (HEADING.exec(rest)) return null;
  if (ORDERED.exec(rest) || BULLET.exec(rest)) return quote;
  if (quote) return popQuote(quote);
  return null;
}

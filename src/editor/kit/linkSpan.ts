import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";

/** 链接的几何：`[文字](url)` 与 `[[双链]]` 各自的三段（整段 / 文字 / 指向）。
 *
 *  链接不是对称标记，不能像 `**` 那样"两侧各写一个"：取消时要整段换成文字，
 *  只删两侧符号会剩一个 `url)`。所以单独一份判据，格式栏与链接输入框共用。 */

export interface LinkSpan {
  kind: "md" | "wiki";
  /** 整个链接，含标记 */
  from: number;
  to: number;
  /** 链接文字（双链是别名那一半，没有别名就是目标） */
  labelFrom: number;
  labelTo: number;
  /** 指向：md 是 URL，双链是目标段；快捷引用没有 URL 时为 -1 */
  targetFrom: number;
  targetTo: number;
}

const WIKI = /!?\[\[([^\]\n]+)\]\]/g;

function wikiSpan(state: EditorState, from: number, to: number): LinkSpan | null {
  const line = state.doc.lineAt(from);
  WIKI.lastIndex = 0;
  for (;;) {
    const match = WIKI.exec(line.text);
    if (!match) return null;
    const start = line.from + match.index;
    const end = start + match[0].length;
    if (end <= from || start >= to) continue;
    const inner = match[1];
    const bar = inner.indexOf("|");
    const label = bar < 0 ? inner : inner.slice(bar + 1);
    const labelFrom = start + 2 + (bar < 0 ? 0 : bar + 1);
    return {
      kind: "wiki",
      from: start,
      to: end,
      labelFrom,
      labelTo: labelFrom + label.length,
      targetFrom: start + 2,
      targetTo: start + 2 + (bar < 0 ? inner.length : bar),
    };
  }
}

/** `from === to` 时按"点"来查：点链接时传进来的就是光标位置。 */
export function linkSpan(state: EditorState, from: number, to: number): LinkSpan | null {
  const end = to > from ? to : from + 1;

  const wiki = wikiSpan(state, from, end);
  if (wiki) return wiki;

  let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, 1);
  while (node && node.name !== "Link") node = node.parent;
  if (!node) return null;
  if (node.to <= from || node.from >= end) return null;

  const url = node.getChild("URL");
  return {
    kind: "md",
    from: node.from,
    to: node.to,
    labelFrom: node.from + 1,
    // `](` 占两个字符：URL 起点往前退两位就是文字的结尾
    labelTo: url ? url.from - 2 : node.to - 1,
    targetFrom: url?.from ?? -1,
    targetTo: url?.to ?? -1,
  };
}

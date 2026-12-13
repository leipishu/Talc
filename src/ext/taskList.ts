import type { MarkdownIt, StateCore } from "markdown-it";

/** GFM 任务列表：`- [x] 做完`。
 *
 *  markdown-it 不认复选框，正文里会原样留下 `[ ]`。这里在 inline 解析之后
 *  把行首的方括号换成真正的 checkbox，并给条目与列表加上类名，
 *  由样式把默认的项目符号收掉。 */

const MARKER = /^\[([ xX])\][ \t]+/;

function addClass(token: TokenLike, name: string): void {
  const current = String(token.attrGet("class") ?? "");
  if (current.split(/\s+/).includes(name)) return;
  token.attrJoin("class", name);
}

/** 给这一条所属的列表与条目补类名。同一个列表的每个条目都会走到这里，
 *  所以加之前先看有没有——`class="task-item task-item"` 没有意义。 */
interface TokenLike {
  type: string;
  attrGet: (name: string) => unknown;
  attrJoin: (name: string, value: string) => void;
}

function markAncestors(tokens: TokenLike[], index: number): void {
  for (let back = index - 2; back >= 0; back--) {
    const candidate = tokens[back];
    if (candidate.type === "list_item_open") addClass(candidate, "task-item");
    if (candidate.type === "bullet_list_open" || candidate.type === "ordered_list_open") {
      addClass(candidate, "task-list");
      return;
    }
    if (candidate.type === "bullet_list_close" || candidate.type === "ordered_list_close") return;
  }
}

/** 把一条 `- [x] 文本` 换成复选框 + 文本。返回是否改动了这一条。 */
function markItem(state: StateCore, index: number): boolean {
  const token = state.tokens[index];
  if (token.type !== "inline") return false;
  const paragraph = state.tokens[index - 1];
  if (!paragraph || paragraph.type !== "paragraph_open") return false;

  const match = MARKER.exec(token.content);
  if (!match) return false;

  const checked = match[1].toLowerCase() === "x";
  token.content = token.content.slice(match[0].length);

  const first = token.children?.[0];
  if (first && first.type === "text") first.content = first.content.replace(MARKER, "");

  const box = new state.Token("html_inline", "", 0);
  box.content = `<input type="checkbox" class="task-check" disabled${checked ? " checked" : ""}>`;
  token.children?.unshift(box);

  markAncestors(state.tokens, index);
  return true;
}

export function installTaskList(md: MarkdownIt): void {
  md.core.ruler.after("inline", "talc_task_list", (state) => {
    for (let index = 0; index < state.tokens.length; index++) markItem(state, index);
  });
}

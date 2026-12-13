import { syntaxTree } from "@codemirror/language";
import { Decoration, WidgetType } from "@codemirror/view";
import type { EditorState, Range } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { HIDE, markOf } from "./deco";
import type { Sink } from "./marks";

/** 正文里的原始 HTML。
 *
 *  编辑器里不执行 HTML（ADR-0002），但也不该把 `<b>`、`<kbd>`、`<details>`
 *  当正文摆着看：那样一篇排版好的笔记在直观模式下全是尖括号。
 *  这里只做两件事：
 *    1. 把标签本身收起来（混合模式压暗），内容照常显示；
 *    2. 按标签名给内容套上对应的行内样式（粗体、下划线、上下标、代码……）。
 *
 *  标签之间的配对按行内栈匹配；跨行容器（`<details>`）只收标签，
 *  内容本来就由块级解析正常排版。 */

const MARK: Record<string, string> = {
  b: "cm-strong",
  strong: "cm-strong",
  i: "cm-em",
  em: "cm-em",
  s: "cm-strike",
  del: "cm-strike",
  strike: "cm-strike",
  u: "cm-underline",
  mark: "cm-mark",
  sub: "cm-sub",
  sup: "cm-sup",
  kbd: "cm-inline-code",
  code: "cm-inline-code",
  a: "cm-link",
};

const VOID = new Set(["br", "img", "hr", "wbr", "input", "source", "col"]);

/** 一行里出现的标签。`<!--` 之类不会匹配：标签名必须是字母开头。 */
const TAG = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;

class BreakWidget extends WidgetType {
  override toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-html-br";
    span.textContent = "↵";
    return span;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

const BR = Decoration.replace({ widget: new BreakWidget() });

function inCode(state: EditorState, pos: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  while (node) {
    if (
      node.name === "FencedCode" ||
      node.name === "CodeBlock" ||
      node.name === "InlineCode" ||
      node.name === "CommentBlock" ||
      node.name === "Comment"
    ) {
      return true;
    }
    node = node.parent;
  }
  return false;
}

interface Open {
  name: string;
  from: number;
  cls: string;
}

/** 一个标签的落点：收起还是压暗。 */
function tagDecoration(from: number, to: number, hideMarks: boolean): Range<Decoration> {
  return hideMarks ? HIDE.range(from, to) : markOf("cm-mark-dim").range(from, to);
}

/** 收尾标签：把同名开标签到这里的区间套上样式。 */
function closeTag(stack: Open[], name: string, from: number, out: Sink["out"]): void {
  const at = stack.map((open) => open.name).lastIndexOf(name);
  if (at < 0) return;
  const open = stack.splice(at, 1)[0];
  if (from > open.from) out.push(markOf(open.cls).range(open.from, from));
}

function scanLine(
  line: { from: number; text: string },
  hideMarks: boolean,
  out: Sink["out"],
): void {
  const stack: Open[] = [];
  TAG.lastIndex = 0;
  let match = TAG.exec(line.text);
  while (match) {
    const closing = match[1] === "/";
    const name = match[2].toLowerCase();
    const from = line.from + match.index;
    const to = from + match[0].length;

    if (!closing && VOID.has(name)) {
      out.push(name === "br" ? BR.range(from, to) : tagDecoration(from, to, hideMarks));
    } else if (closing) {
      closeTag(stack, name, from, out);
      out.push(tagDecoration(from, to, hideMarks));
    } else {
      const cls = MARK[name];
      if (cls) stack.push({ name, from: to, cls });
      out.push(tagDecoration(from, to, hideMarks));
    }

    match = TAG.exec(line.text);
  }
}

/** 挂 HTML 标签装饰。 */
export function pushHtml(sink: Sink, hideMarks: boolean): void {
  const { state, out, clip } = sink;
  const first = state.doc.lineAt(clip.from).number;
  const last = state.doc.lineAt(Math.min(clip.to, state.doc.length)).number;

  for (let number = first; number <= last; number++) {
    const line = state.doc.line(number);
    if (!line.text.includes("<")) continue;
    if (inCode(state, line.from)) continue;
    scanLine(line, hideMarks, out);
  }
}

/** HTML 注释整段收起来：它是给作者看的，不是正文。 */
export function pushComments(sink: Sink, hideMarks: boolean): void {
  const { state, out, clip } = sink;
  syntaxTree(state).iterate({
    from: clip.from,
    to: clip.to,
    enter: (node) => {
      if (node.name !== "CommentBlock" && node.name !== "Comment") return;
      // 替换装饰不能跨行（CodeMirror 会直接抛错），按行拆开收
      const first = state.doc.lineAt(node.from).number;
      const last = state.doc.lineAt(node.to).number;
      for (let number = first; number <= last; number++) {
        const line = state.doc.line(number);
        const from = number === first ? node.from : line.from;
        const to = number === last ? node.to : line.to;
        if (to > from) out.push(tagDecoration(from, to, hideMarks));
      }
    },
  });
}

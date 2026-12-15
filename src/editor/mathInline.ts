import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { Decoration, WidgetType } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { inlineMathAt } from "../ext/mathScan";
import { markOf } from "./deco";
import type { Clip, Sink } from "./marks";

/** 行内公式 `$x$`。lezer 的 markdown 语法不认识它，只能按原文扫。
 *
 *  和块级公式（`$$`，见 `extBlocks`）分工：这里只管同一行内成对的 `$…$`，
 *  `$$` 一律跳过——那是块级的分隔符，交给块级装饰。
 *
 *  识别口径与预览共用 `inlineMathAt`，两边不会一个渲染一个不渲染。 */

export interface MathSpan {
  from: number;
  to: number;
  tex: string;
}

/** 代码块 / 行内代码里的 `$` 不是公式。 */
function inCode(state: EditorState, pos: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  while (node) {
    if (
      node.name === "InlineCode" ||
      node.name === "FencedCode" ||
      node.name === "CodeBlock" ||
      node.name === "CodeText"
    ) {
      return true;
    }
    node = node.parent;
  }
  return false;
}

/** 扫视口内的行，收集 `$…$`。`$$` 块整行跳过（由 `extBlocks` 处理）。 */
export function scanInlineMath(state: EditorState, clip: Clip): MathSpan[] {
  const out: MathSpan[] = [];
  const first = state.doc.lineAt(clip.from).number;
  const last = state.doc.lineAt(Math.min(clip.to, state.doc.length)).number;

  for (let number = first; number <= last; number++) {
    const line = state.doc.line(number);
    const text = line.text;
    if (text.trim() === "$$" || text.trimStart().startsWith("$$")) continue;

    let at = 0;
    while (at < text.length) {
      const found = text.indexOf("$", at);
      if (found < 0) break;
      // 转义的 `\$` 不是公式起点
      if (found > 0 && text[found - 1] === "\\") {
        at = found + 1;
        continue;
      }
      const span = inlineMathAt(text, found, text.length);
      if (!span) {
        at = found + 1;
        continue;
      }
      const from = line.from + span.from;
      if (!inCode(state, from)) {
        out.push({ from, to: line.from + span.to, tex: span.tex });
      }
      at = span.to;
    }
  }
  return out;
}

class MathWidget extends WidgetType {
  constructor(private readonly tex: string) {
    super();
  }

  override eq(other: MathWidget): boolean {
    return other.tex === this.tex;
  }

  override toDOM(): HTMLElement {
    const el = document.createElement("span");
    el.className = "cm-math";
    el.dataset.tex = this.tex;
    el.textContent = this.tex;
    // KaTeX 按需下载：没有公式的文档不会为它付体积
    void import("../ext/katex").then(({ renderMath }) => {
      el.innerHTML = renderMath(this.tex, false);
      el.classList.add("is-ready");
    });
    return el;
  }

  /** 点它要能进可视化编辑器（`extClick` 接 mousedown），所以别把事件吞掉 */
  override ignoreEvent(): boolean {
    return false;
  }
}

/** 直观模式换成渲染结果，混合模式只压暗源码。 */
export function pushInlineMath(sink: Sink, hideMarks: boolean, spans: MathSpan[]): void {
  for (const span of spans) {
    if (hideMarks) {
      sink.out.push(
        Decoration.replace({ widget: new MathWidget(span.tex), atomic: true }).range(
          span.from,
          span.to,
        ),
      );
    } else {
      sink.out.push(markOf("cm-mark-dim").range(span.from, span.to));
    }
  }
}

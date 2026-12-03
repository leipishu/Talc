import { syntaxTree } from "@codemirror/language";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import type { Range } from "@codemirror/state";
import { lineOf, markOf } from "./deco";

/** 源码模式下按语法节点上色。
 *
 *  lezer-markdown 把所有包裹符号（`#`、`>`、`-`、`**`、`` ` ``、`[]()`）
 *  都映射到同一个 tag `processingInstruction`，HighlightStyle 只能给它们
 *  同一种颜色。要做到"不同符号不同色"，只能按节点名逐个加 class。
 *
 *  代价是源码模式多一次视口扫描；只扫视口，不扫全文。 */
const TOKEN: Record<string, string> = {
  HeaderMark: "cm-tok-hash",
  QuoteMark: "cm-tok-quote",
  ListMark: "cm-tok-list",
  EmphasisMark: "cm-tok-em",
  StrikethroughMark: "cm-tok-strike",
  CodeMark: "cm-tok-code",
  LinkMark: "cm-tok-link",
  URL: "cm-tok-url",
  LinkTitle: "cm-tok-title",
  CodeInfo: "cm-tok-info",
  Escape: "cm-tok-escape",
  TableDelimiter: "cm-tok-table",
  HTMLTag: "cm-tok-html",
  Comment: "cm-tok-html",
  CommentBlock: "cm-tok-html",
  Entity: "cm-tok-escape",
  HorizontalRule: "cm-src-rule",
};

const CODE_BLOCK = new Set(["FencedCode", "CodeBlock"]);

function build(view: EditorView): DecorationSet {
  const { state } = view;
  const out: Range<Decoration>[] = [];

  syntaxTree(state).iterate({
    from: view.viewport.from,
    to: view.viewport.to,
    enter: (node) => {
      const cls = TOKEN[node.name];
      if (cls) {
        out.push(markOf(cls).range(node.from, node.to));
        return;
      }
      if (!CODE_BLOCK.has(node.name)) return;

      // 整块刷一层底色，和直观模式的代码块对得上
      const first = state.doc.lineAt(node.from).number;
      const last = state.doc.lineAt(Math.min(node.to, state.doc.length)).number;
      for (let number = first; number <= last; number++) {
        const line = state.doc.line(number);
        if (line.from < view.viewport.from || line.from > view.viewport.to) continue;
        const edge =
          number === first && number === last
            ? " cm-src-code-open cm-src-code-close"
            : number === first
              ? " cm-src-code-open"
              : number === last
                ? " cm-src-code-close"
                : "";
        out.push(lineOf(`cm-src-code${edge}`).range(line.from));
      }
    },
  });

  return Decoration.set(out, true);
}

/** 源码模式的语法着色。只跟随文档与视口变化，不跟随光标。 */
export const sourceTokens = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = build(view);
    }

    update(update: ViewUpdate): void {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = build(update.view);
      }
    }
  },
  { decorations: (value) => value.decorations },
);

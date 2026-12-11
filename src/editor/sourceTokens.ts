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
import { frontMatterRange } from "./frontMatterField";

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
  TaskMarker: "cm-tok-task",
  EmphasisMark: "cm-tok-em",
  StrikethroughMark: "cm-tok-strike",
  CodeMark: "cm-tok-code",
  InlineCode: "cm-src-inline-code",
  LinkMark: "cm-tok-link",
  URL: "cm-tok-url",
  LinkTitle: "cm-tok-title",
  CodeInfo: "cm-tok-info",
  Escape: "cm-tok-escape",
  TableDelimiter: "cm-tok-table",
  TableHeader: "cm-src-table-head",
  HTMLTag: "cm-tok-html",
  HTMLBlock: "cm-tok-html",
  Comment: "cm-tok-html",
  CommentBlock: "cm-tok-html",
  Entity: "cm-tok-escape",
  HorizontalRule: "cm-src-rule",
};

/** front-matter 的键名：`title:`、`tags:` 这类顶格的 `名字 + 冒号`。 */
const FRONT_KEY = /^([A-Za-z0-9_][\w.-]*)(\s*:)/;

function build(view: EditorView): DecorationSet {
  const { state } = view;
  const out: Range<Decoration>[] = [];
  const front = frontMatterRange(state);

  // front-matter：整段压回正文样式（YAML 里的 `#`、`---` 会被 markdown 语法树
  // 当成标题与分隔线），再单独给分隔线和键名上色——元数据要一眼看出边界和字段，
  // 但不必整段刷底色
  if (front) {
    const first = state.doc.lineAt(front.from).number;
    const last = state.doc.lineAt(front.to).number;
    for (let number = first; number <= last; number++) {
      const line = state.doc.line(number);
      out.push(lineOf("cm-src-frontmatter").range(line.from));
      const trimmed = line.text.trim();
      if (trimmed === "---" || trimmed === "...") {
        out.push(markOf("cm-fm-rule").range(line.from, line.to));
        continue;
      }
      const key = FRONT_KEY.exec(line.text);
      if (key) out.push(markOf("cm-fm-key").range(line.from, line.from + key[1].length));
    }
  }

  syntaxTree(state).iterate({
    from: view.viewport.from,
    to: view.viewport.to,
    enter: (node) => {
      // 元数据块里的语法节点不上色，避免 YAML 被当成标题/分隔线
      if (front && node.from >= front.from && node.to <= front.to) return false;
      const cls = TOKEN[node.name];
      if (cls) out.push(markOf(cls).range(node.from, node.to));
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

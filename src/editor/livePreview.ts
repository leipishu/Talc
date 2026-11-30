import { syntaxTree } from "@codemirror/language";
import { StateField, type EditorState, type Extension, type Range } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";

/** Front matter is owned by the properties panel in live mode, so the raw
 *  block is collapsed instead of being shown twice. */
/** 无序列表的标记换成一个真正的圆点，所见即所得下才像个列表。 */
class BulletWidget extends WidgetType {
  override toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-bullet";
    span.textContent = "•";
    return span;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

class EmptyWidget extends WidgetType {
  override toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-fm-hidden";
    return span;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

function frontMatterRange(state: EditorState): { from: number; to: number } | null {
  if (state.doc.lines < 3) return null;
  if (state.doc.line(1).text.trim() !== "---") return null;
  for (let i = 2; i <= state.doc.lines; i++) {
    if (state.doc.line(i).text.trim() === "---") {
      return { from: state.doc.line(1).from, to: state.doc.line(i).to };
    }
  }
  return null;
}

function buildFrontMatter(state: EditorState): DecorationSet {
  const range = frontMatterRange(state);
  if (!range) return Decoration.none;
  return Decoration.set([
    Decoration.replace({ block: true, widget: new EmptyWidget() }).range(range.from, range.to),
  ]);
}

const frontMatterField: StateField<DecorationSet> = StateField.define<DecorationSet>({
  create: buildFrontMatter,
  update(value, tr) {
    if (!tr.docChanged) return value;
    return buildFrontMatter(tr.state);
  },
  provide: (field) => EditorView.decorations.from(field),
});

const HIDDEN_MARKS = new Set([
  "HeaderMark",
  "EmphasisMark",
  "CodeMark",
  "LinkMark",
  "StrikethroughMark",
  "LinkTitle",
  "QuoteMark",
  "URL",
]);

function pushLineDecorations(
  state: EditorState,
  from: number,
  to: number,
  cls: string,
  out: Range<Decoration>[],
): void {
  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(Math.max(from, to - 1)).number;
  for (let i = first; i <= last; i++) {
    out.push(Decoration.line({ class: cls }).range(state.doc.line(i).from));
  }
}

export type PreviewLevel = "hybrid" | "wysiwyg";

interface InlineCtx {
  state: EditorState;
  out: Range<Decoration>[];
  hideMarks: boolean;
  activeLine: number;
}

/** 行内标记的处理：混合模式压暗，所见即所得隐藏（光标所在行例外）。 */
function handleInline(name: string, from: number, to: number, ctx: InlineCtx): boolean {
  if (name === "ListMark" && ctx.hideMarks) {
    const source = ctx.state.doc.sliceString(from, to);
    if (/^[-*+]$/.test(source)) {
      ctx.out.push(Decoration.replace({ widget: new BulletWidget() }).range(from, to));
    }
    return true;
  }

  if (!HIDDEN_MARKS.has(name)) return false;

  const onActiveLine = ctx.state.doc.lineAt(from).number === ctx.activeLine;
  if (!ctx.hideMarks || onActiveLine) {
    ctx.out.push(Decoration.mark({ class: "cm-mark-dim" }).range(from, to));
  } else {
    ctx.out.push(Decoration.replace({}).range(from, to));
  }
  return true;
}

/** hybrid 保留标记（压暗），wysiwyg 隐藏标记、只在光标所在行露出。 */
/** 表格按行加底色，一眼能看出边界。 */
function pushTableLines(view: EditorView, out: Range<Decoration>[]): void {
  const { state } = view;
  const first = state.doc.lineAt(view.viewport.from).number;
  const last = state.doc.lineAt(view.viewport.to).number;

  for (let number = first; number <= last; number++) {
    const line = state.doc.line(number);
    if (/^\s*\|.*\|\s*$/.test(line.text)) {
      out.push(Decoration.line({ class: "cm-table-line" }).range(line.from));
    }
  }
}

function buildDecorations(view: EditorView, level: PreviewLevel): DecorationSet {
  const { state } = view;
  const out: Range<Decoration>[] = [];
  const activeLine = view.hasFocus ? state.doc.lineAt(state.selection.main.head).number : -1;
  const hideMarks = level === "wysiwyg";

  const mark = (cls: string, from: number, to: number) =>
    out.push(Decoration.mark({ class: cls }).range(from, to));

  syntaxTree(state).iterate({
    from: view.viewport.from,
    to: view.viewport.to,
    enter: (node) => {
      const name = node.name;

      if (name.startsWith("ATXHeading") || name.startsWith("SetextHeading")) {
        const level = name.slice(-1);
        const line = state.doc.lineAt(node.from);
        out.push(Decoration.line({ class: `cm-h${level}` }).range(line.from));
        return;
      }

      switch (name) {
        case "StrongEmphasis":
          mark("cm-strong", node.from, node.to);
          return;
        case "Emphasis":
          mark("cm-em", node.from, node.to);
          return;
        case "InlineCode":
          mark("cm-inline-code", node.from, node.to);
          return;
        case "Link":
          mark("cm-link", node.from, node.to);
          return;
        case "Blockquote":
          pushLineDecorations(state, node.from, node.to, "cm-quote", out);
          return;
        case "FencedCode":
        case "CodeBlock": {
          pushLineDecorations(state, node.from, node.to, "cm-code-line", out);
          const first = state.doc.lineAt(node.from).number;
          const last = state.doc.lineAt(Math.max(node.from, node.to - 1)).number;
          out.push(Decoration.line({ class: "cm-code-open" }).range(state.doc.line(first).from));
          out.push(Decoration.line({ class: "cm-code-close" }).range(state.doc.line(last).from));
          return;
        }
        case "HorizontalRule":
          pushLineDecorations(state, node.from, node.to, "cm-hr", out);
          break;
        default:
          break;
      }

      handleInline(name, node.from, node.to, { state, out, hideMarks, activeLine });
    },
  });

  pushTableLines(view, out);
  return Decoration.set(out, true);
}

function pluginFor(level: PreviewLevel) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = buildDecorations(view, level);
      }
      update(update: ViewUpdate): void {
        if (update.docChanged || update.selectionSet || update.viewportChanged) {
          this.decorations = buildDecorations(update.view, level);
        }
      }
    },
    { decorations: (value) => value.decorations },
  );
}

export function livePreview(level: PreviewLevel = "wysiwyg"): Extension {
  const plugin = pluginFor(level);
  return [
    frontMatterField,
    plugin,
    EditorView.atomicRanges.of((view) => view.plugin(plugin)?.decorations ?? Decoration.none),
  ];
}

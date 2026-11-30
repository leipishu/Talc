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

function buildDecorations(view: EditorView): DecorationSet {
  const { state } = view;
  const out: Range<Decoration>[] = [];
  // Only reveal markers while the editor actually has focus, so an opened
  //  document reads cleanly instead of showing syntax on the first line.
  const activeLine = view.hasFocus ? state.doc.lineAt(state.selection.main.head).number : -1;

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
        case "CodeBlock":
          pushLineDecorations(state, node.from, node.to, "cm-code-line", out);
          return;
        case "HorizontalRule":
          pushLineDecorations(state, node.from, node.to, "cm-hr", out);
          break;
        default:
          break;
      }

      if (HIDDEN_MARKS.has(name)) {
        const onActiveLine = state.doc.lineAt(node.from).number === activeLine;
        if (onActiveLine) mark("cm-mark-dim", node.from, node.to);
        else out.push(Decoration.replace({}).range(node.from, node.to));
      }
    },
  });

  return Decoration.set(out, true);
}

class LivePreview {
  decorations: DecorationSet;
  constructor(view: EditorView) {
    this.decorations = buildDecorations(view);
  }
  update(update: ViewUpdate): void {
    if (update.docChanged || update.selectionSet || update.viewportChanged) {
      this.decorations = buildDecorations(update.view);
    }
  }
}

const livePlugin = ViewPlugin.fromClass(LivePreview, {
  decorations: (value) => value.decorations,
});

export function livePreview(): Extension {
  return [
    frontMatterField,
    livePlugin,
    EditorView.atomicRanges.of((view) => view.plugin(livePlugin)?.decorations ?? Decoration.none),
  ];
}

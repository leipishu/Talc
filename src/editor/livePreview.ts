import { syntaxTree } from "@codemirror/language";
import { parseTable, TableWidget } from "./tableWidget";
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

/** 水平分割线：渲染成真正的线，而不是三个减号。 */
class RuleWidget extends WidgetType {
  override toDOM(): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "cm-rule";
    return wrap;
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
}

/** 行内标记的处理：混合模式压暗，所见即所得隐藏（光标所在行例外）。 */
function handleInline(name: string, from: number, to: number, ctx: InlineCtx): boolean {
  // 标记后面那个空格属于标记本身："### " 里的空格不该留在正文里
  const end = ctx.state.doc.sliceString(to, to + 1) === " " ? to + 1 : to;

  if (name === "ListMark" && ctx.hideMarks) {
    const source = ctx.state.doc.sliceString(from, to);
    if (/^[-*+]$/.test(source)) {
      ctx.out.push(Decoration.replace({ widget: new BulletWidget() }).range(from, end));
    }
    return true;
  }

  if (!HIDDEN_MARKS.has(name)) return false;

  // 直观模式永不展开标记：要改格式用格式栏，不做"点开就露源码"
  if (ctx.hideMarks) {
    ctx.out.push(Decoration.replace({}).range(from, end));
  } else {
    ctx.out.push(Decoration.mark({ class: "cm-mark-dim" }).range(from, end));
  }
  return true;
}

/** hybrid 保留标记（压暗），wysiwyg 隐藏标记、只在光标所在行露出。 */
/** 表格按行加底色，一眼能看出边界。直观模式下整块已被替换，不能再加。 */
function pushTableLines(view: EditorView, out: Range<Decoration>[], hideMarks: boolean): void {
  if (hideMarks) return;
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

/** 块级装饰不能由 ViewPlugin 提供，必须是 StateField。 */
function buildBlocks(state: EditorState, level: PreviewLevel): DecorationSet {
  if (level !== "wysiwyg") return Decoration.none;

  const out: Range<Decoration>[] = [];
  const front = frontMatterRange(state);

  syntaxTree(state).iterate({
    enter: (node) => {
      if (front && node.from >= front.from && node.to <= front.to) return;
      if (node.name === "HorizontalRule") {
        out.push(
          Decoration.replace({ block: true, widget: new RuleWidget() }).range(node.from, node.to),
        );
        return;
      }
      if (node.name === "Table") {
        const deco = tableDecoration(state, node.from, node.to, true);
        if (deco) out.push(deco);
      }
    },
  });

  return Decoration.set(out, true);
}

function blockField(level: PreviewLevel): StateField<DecorationSet> {
  return StateField.define<DecorationSet>({
    create: (state) => buildBlocks(state, level),
    update: (value, tr) => (tr.docChanged ? buildBlocks(tr.state, level) : value),
    provide: (field) => EditorView.decorations.from(field),
  });
}

/** 表格整块换成可编辑的真表格；混合模式仍显示源码。 */
function tableDecoration(
  state: EditorState,
  from: number,
  to: number,
  hideMarks: boolean,
): Range<Decoration> | null {
  if (!hideMarks) return null;
  const source = state.doc.sliceString(from, to);
  const data = parseTable(source);
  if (!data) return null;
  return Decoration.replace({
    block: true,
    widget: new TableWidget(data, from, to, source),
  }).range(from, to);
}

const CALLOUT = /\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i;

/** 引用块首行是不是 GitHub 提示块。 */
function calloutKind(state: EditorState, from: number): string | null {
  const first = state.doc.lineAt(from).text;
  const match = CALLOUT.exec(first);
  return match ? match[1].toLowerCase() : null;
}

/** 块级节点：标题、引用、代码块、分割线、表格。返回 true 表示已处理。 */
interface BlockCtx {
  state: EditorState;
  out: Range<Decoration>[];
  hideMarks: boolean;
}

function handleBlock(name: string, from: number, to: number, ctx: BlockCtx): boolean {
  const { state, out, hideMarks } = ctx;
  if (name.startsWith("ATXHeading") || name.startsWith("SetextHeading")) {
    const level = name.slice(-1);
    out.push(Decoration.line({ class: `cm-h${level}` }).range(state.doc.lineAt(from).from));
    return true;
  }

  switch (name) {
    case "Blockquote": {
      const kind = calloutKind(state, from);
      const cls = kind ? `cm-quote cm-callout cm-callout--${kind}` : "cm-quote";
      pushLineDecorations(state, from, to, cls, out);
      if (kind) {
        const line = state.doc.lineAt(from);
        out.push(Decoration.line({ class: "cm-callout-head" }).range(line.from));
        if (hideMarks) {
          // 直观模式把 [!TIP] 换成一个标签，正文里不再出现方括号
          const marker = /^\s*>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(line.text);
          if (marker) {
            out.push(
              Decoration.replace({}).range(
                line.from + marker[0].indexOf("["),
                line.from + marker[0].length,
              ),
            );
          }
        }
      }
      return true;
    }
    case "FencedCode":
    case "CodeBlock": {
      pushLineDecorations(state, from, to, "cm-code-line", out);
      const first = state.doc.lineAt(from).number;
      const last = state.doc.lineAt(Math.max(from, to - 1)).number;
      out.push(Decoration.line({ class: "cm-code-open" }).range(state.doc.line(first).from));
      out.push(Decoration.line({ class: "cm-code-close" }).range(state.doc.line(last).from));
      return true;
    }
    case "HorizontalRule":
      if (!hideMarks) pushLineDecorations(state, from, to, "cm-hr", out);
      return true;
    default:
      return false;
  }
}

const INLINE: Record<string, string> = {
  StrongEmphasis: "cm-strong",
  Emphasis: "cm-em",
  InlineCode: "cm-inline-code",
  Link: "cm-link",
};

function buildDecorations(view: EditorView, level: PreviewLevel): DecorationSet {
  const { state } = view;
  const out: Range<Decoration>[] = [];
  const hideMarks = level === "wysiwyg";
  const front = frontMatterRange(state);

  syntaxTree(state).iterate({
    from: view.viewport.from,
    to: view.viewport.to,
    enter: (node) => {
      const name = node.name;
      // front-matter 已经被整块折叠，里面的 --- 不能再当成分割线
      if (front && node.from >= front.from && node.to <= front.to) return;
      if (handleBlock(name, node.from, node.to, { state, out, hideMarks })) return;

      const inline = INLINE[name];
      if (inline) {
        out.push(Decoration.mark({ class: inline }).range(node.from, node.to));
        return;
      }
      handleInline(name, node.from, node.to, { state, out, hideMarks });
    },
  });

  pushTableLines(view, out, hideMarks);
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
        // 装饰不依赖光标位置（直观模式恒定隐藏标记），选区变化时整屏重算纯属浪费：
        // 每次点一下、拖一下选区都要重走一遍语法树。
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildDecorations(update.view, level);
        }
      }
    },
    { decorations: (value) => value.decorations },
  );
}

export function livePreview(level: PreviewLevel = "wysiwyg"): Extension {
  const plugin = pluginFor(level);
  const blocks = blockField(level);
  return [
    frontMatterField,
    blocks,
    plugin,
    EditorView.atomicRanges.of(
      (view) =>
        view.state.field(blocks, false) ?? view.plugin(plugin)?.decorations ?? Decoration.none,
    ),
  ];
}

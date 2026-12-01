import { syntaxTree } from "@codemirror/language";
import { frontMatterField, frontMatterRange } from "./frontMatterField";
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

/** 块尾落在文档末尾时，`to - 1` 会指到上一行的换行符上，末尾那个空行就被漏掉了
 *  （刚敲完 ``` 回车，光标那行没有代码块底色）。 */
function lastPos(state: EditorState, to: number): number {
  return to >= state.doc.length ? to : to - 1;
}

function pushLines(
  state: EditorState,
  first: number,
  last: number,
  cls: string,
  out: Range<Decoration>[],
): void {
  for (let i = first; i <= last; i++) {
    out.push(Decoration.line({ class: cls }).range(state.doc.line(i).from));
  }
}

function pushLineDecorations(
  state: EditorState,
  from: number,
  to: number,
  cls: string,
  out: Range<Decoration>[],
): void {
  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(lastPos(state, to)).number;
  pushLines(state, first, last, cls, out);
}

export type PreviewLevel = "hybrid" | "wysiwyg";

interface InlineCtx {
  state: EditorState;
  out: Range<Decoration>[];
  hideMarks: boolean;
  /** 光标正贴着这段标记（也就是"正在打这几个字符"），该把它原样露出来 */
  typing: (from: number, to: number) => boolean;
}

/** 只有空光标、且光标停在标记本身或紧贴标记末尾时才算"正在输入"。
 *  打完 `##` 光标停在标记末尾 → 露出；再敲一个空格光标就落到标记外面 → 收起并套用样式。
 *  ``` 这类块级标记同理：回车换行后光标离开，围栏才收起来。 */
function typingTest(state: EditorState): (from: number, to: number) => boolean {
  const main = state.selection.main;
  if (!main.empty) return () => false;
  const pos = main.head;
  return (from, to) => pos >= from && pos <= to;
}

/** 比 typingTest 更严：光标必须已经进到标记里面（打在第一个字符之后）。
 *  用来判断"样式要不要先等一等"——点在行首（还没开始打）不算。 */
function pendingTest(state: EditorState): (from: number, to: number) => boolean {
  const main = state.selection.main;
  if (!main.empty) return () => false;
  const pos = main.head;
  return (from, to) => pos > from && pos <= to;
}

/** 行内标记的处理：混合模式压暗，所见即所得隐藏（正在输入的标记例外）。 */
function handleInline(name: string, from: number, to: number, ctx: InlineCtx): boolean {
  // 标记后面那个空格属于标记本身："### " 里的空格不该留在正文里
  const end = ctx.state.doc.sliceString(to, to + 1) === " " ? to + 1 : to;

  if (name === "ListMark" && ctx.hideMarks) {
    const source = ctx.state.doc.sliceString(from, to);
    if (ctx.typing(from, to)) {
      ctx.out.push(Decoration.mark({ class: "cm-mark-live" }).range(from, end));
    } else if (/^[-*+]$/.test(source)) {
      ctx.out.push(Decoration.replace({ widget: new BulletWidget() }).range(from, end));
    }
    return true;
  }

  if (!HIDDEN_MARKS.has(name)) return false;

  if (!ctx.hideMarks) {
    ctx.out.push(Decoration.mark({ class: "cm-mark-dim" }).range(from, end));
    return true;
  }

  // 正在打这几个字符就先原样显示，等触发符（空格 / 回车）把光标推走再收起
  const style = ctx.typing(from, to) ? "cm-mark-live" : null;
  if (style) {
    ctx.out.push(Decoration.mark({ class: style }).range(from, end));
  } else {
    ctx.out.push(Decoration.replace({}).range(from, end));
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
  /** 光标正停在标记里（正在打这几个字符），块级样式先别套上去 */
  pending: (from: number, to: number) => boolean;
}

/** 代码块：围栏 ` ``` ` 还在输入时（回车才真正开始），首行先保持普通样式。 */
function handleCodeBlock(from: number, to: number, ctx: BlockCtx): void {
  const { state, out } = ctx;
  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(lastPos(state, to)).number;
  const typingFence = ctx.hideMarks && ctx.pending(from, from + 3);

  // 首行是围栏且还在打：从第二行开始刷底色，圆角也先不加
  pushLines(state, typingFence ? first + 1 : first, last, "cm-code-line", out);
  if (typingFence) return;

  out.push(Decoration.line({ class: "cm-code-open" }).range(state.doc.line(first).from));
  out.push(Decoration.line({ class: "cm-code-close" }).range(state.doc.line(last).from));
}

function handleBlock(name: string, from: number, to: number, ctx: BlockCtx): boolean {
  const { state, out, hideMarks } = ctx;
  if (name.startsWith("ATXHeading") || name.startsWith("SetextHeading")) {
    const level = name.slice(-1);
    // `##` 打完还没敲空格：字号先别顶上去，等空格把光标推出标记再套标题样式
    const mark = Number(level);
    if (!ctx.pending(from, from + mark)) {
      out.push(Decoration.line({ class: `cm-h${level}` }).range(state.doc.lineAt(from).from));
    }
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
    case "CodeBlock":
      handleCodeBlock(from, to, ctx);
      return true;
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
  const typing = typingTest(state);
  const pending = pendingTest(state);

  syntaxTree(state).iterate({
    from: view.viewport.from,
    to: view.viewport.to,
    enter: (node) => {
      const name = node.name;
      // front-matter 已经被整块折叠，里面的 --- 不能再当成分割线
      if (front && node.from >= front.from && node.to <= front.to) return;
      if (handleBlock(name, node.from, node.to, { state, out, hideMarks, pending })) return;

      const inline = INLINE[name];
      if (inline) {
        out.push(Decoration.mark({ class: inline }).range(node.from, node.to));
        return;
      }
      handleInline(name, node.from, node.to, { state, out, hideMarks, typing });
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
        // 标记要不要露出来取决于光标位置，所以选区变化也得重算——
        // 但只算视口内的行，代价是固定的，不会随文档变长。
        if (update.docChanged || update.viewportChanged || update.selectionSet) {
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

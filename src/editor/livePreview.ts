import { syntaxTree } from "@codemirror/language";
import { frontMatterField, frontMatterRange } from "./frontMatterField";
import { CalloutWidget } from "./callout";
import { handleInline, INLINE } from "./inline";
import { silentJump } from "./silent";
import { mayCreateBlock } from "./structural";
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

/** 程序化跳转之后进入"抑制显示"状态，直到用户真的开始输入或用鼠标点选。
 *  没有这一层，大纲跳到 `## 标题` 会立刻把 `##` 露出来。 */
const revealField = StateField.define<boolean>({
  // 新文档从"完全隐藏"起步：打开文件不该先把 `#` 或 `**` 摆在眼前
  create: () => true,
  update(suppressed, tr) {
    if (tr.annotation(silentJump)) return true;
    if (tr.isUserEvent("input") || tr.isUserEvent("select") || tr.isUserEvent("delete")) {
      return false;
    }
    return suppressed;
  },
});

function marksVisible(state: EditorState): boolean {
  return state.field(revealField, false) !== true;
}

/** 用户正在敲、还没按回车的那一行。`---` 与 ``` 在这一行上先保持源码形态，
 *  回车或把光标移走之后才算"落定"，这时才变成分割线 / 代码块。 */
const openLineField = StateField.define<number>({
  create: () => -1,
  update(value, tr) {
    if (tr.annotation(silentJump)) return -1;
    if (!tr.docChanged) return tr.selection ? -1 : value;

    let newline = false;
    tr.changes.iterChanges((_from, _to, _fromNew, _toNew, inserted) => {
      if (inserted.toString().includes("\n")) newline = true;
    });
    if (newline) return -1;
    if (tr.isUserEvent("input.type") || tr.isUserEvent("delete")) {
      return tr.state.doc.lineAt(tr.newSelection.main.head).number;
    }
    return -1;
  },
});

/** 这一行还没落定：光标正在这行输入，或者行尾还没换行。 */
function openBlock(state: EditorState, pos: number): boolean {
  if (state.field(openLineField, false) === state.doc.lineAt(pos).number) return true;
  return state.doc.lineAt(pos).to >= state.doc.length;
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

/** 只有空光标、且光标停在标记本身或紧贴标记末尾时才算"正在输入"。
 *  打完 `##` 光标停在标记末尾 → 露出；再敲一个空格光标就落到标记外面 → 收起并套用样式。
 *  ``` 这类块级标记同理：回车换行后光标离开，围栏才收起来。
 *  程序化跳转后一律不露出：用户还没动手，露出来只会打断阅读。 */
function typingTest(state: EditorState): (from: number, to: number) => boolean {
  if (!marksVisible(state)) return () => false;
  const main = state.selection.main;
  if (!main.empty) return () => false;
  const pos = main.head;
  return (from, to) => pos >= from && pos <= to;
}

/** 比 typingTest 更严：光标必须已经进到标记里面（打在第一个字符之后）。
 *  用来判断"样式要不要先等一等"——点在行首（还没开始打）不算。 */
function pendingTest(state: EditorState): (from: number, to: number) => boolean {
  if (!marksVisible(state)) return () => false;
  const main = state.selection.main;
  if (!main.empty) return () => false;
  const pos = main.head;
  return (from, to) => pos > from && pos <= to;
}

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
        // 行尾还没回车：仍然是三个减号，等换行落定再画线
        if (!openBlock(state, node.from)) {
          out.push(
            Decoration.replace({ block: true, widget: new RuleWidget() }).range(node.from, node.to),
          );
        }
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

/** 块级装饰：表格整块换成可编辑的表格，分割线画成线。 */
function blockField(level: PreviewLevel): StateField<DecorationSet> {
  return StateField.define<DecorationSet>({
    create: (state) => buildBlocks(state, level),
    // 光标移开意味着那一行落定了，块级装饰要跟着重算一次
    update: (value, tr) => {
      const moved =
        (tr.startState.field(openLineField, false) ?? -1) !==
        (tr.state.field(openLineField, false) ?? -1);

      if (!tr.docChanged) return moved ? buildBlocks(tr.state, level) : value;
      // 这篇里没有表格也没有分割线，改动里又凑不出它们：重扫全文只会得到空集合。
      // 普通打字走的就是这条路，省掉一次整篇语法树遍历。
      if (value.size === 0 && !mayCreateBlock(tr)) return value;
      return buildBlocks(tr.state, level);
    },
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

/** 围栏是否已经闭合：末行必须是围栏行，且不能是开头那一行自己。
 *  没闭合的围栏在 markdown 里会一路吃到文末——正文立刻变成代码块，
 *  看起来就像"敲了三个反引号，下文全被吞了"。 */
function fenceClosed(state: EditorState, from: number, to: number): boolean {
  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(lastPos(state, to)).number;
  if (first === last) return false;
  return /^\s{0,3}(`{3,}|~{3,})\s*$/.test(state.doc.line(last).text);
}

/** 代码块：围栏 ` ``` ` 还没闭合时整段按普通文本处理，闭合之后才成块。 */
function handleCodeBlock(from: number, to: number, ctx: BlockCtx): void {
  const { state, out } = ctx;
  // 缩进代码块没有围栏，不受"未闭合"规则影响
  const fenced = /^\s{0,3}(`{3,}|~{3,})/.test(state.doc.lineAt(from).text);
  if (fenced && !fenceClosed(state, from, to)) return;

  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(lastPos(state, to)).number;
  // 围栏这一行还没落定（刚敲完三个反引号 / 正在补语言）：先不套代码块样式
  const typingFence = ctx.hideMarks && (ctx.pending(from, from + 3) || openBlock(state, from));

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
      if (kind && hideMarks) {
        // 直观模式把 [!TIP] 换成一个标签，正文里不再出现方括号
        const line = state.doc.lineAt(from);
        const marker = /^\s*>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(line.text);
        if (marker) {
          out.push(
            Decoration.replace({ widget: new CalloutWidget(kind) }).range(
              line.from + marker[0].indexOf("["),
              line.from + marker[0].length,
            ),
          );
        }
      }
      return true;
    }
    case "FencedCode":
    case "CodeBlock":
      handleCodeBlock(from, to, ctx);
      return true;
    case "HorizontalRule":
      if (!hideMarks && !openBlock(state, from)) pushLineDecorations(state, from, to, "cm-hr", out);
      return true;
    default:
      return false;
  }
}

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
        // 程序化跳转即使没移动光标也要重算：它把"抑制露出"打开了。
        const jumped = update.transactions.some((tr) => tr.annotation(silentJump) !== undefined);
        if (update.docChanged || update.viewportChanged || update.selectionSet || jumped) {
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
    revealField,
    openLineField,
    blocks,
    plugin,
    EditorView.atomicRanges.of(
      (view) =>
        view.state.field(blocks, false) ?? view.plugin(plugin)?.decorations ?? Decoration.none,
    ),
  ];
}

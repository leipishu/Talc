import { syntaxTree } from "@codemirror/language";
import { frontMatterRange } from "./frontMatterField";
import { CalloutWidget } from "./callout";
import { lineOf } from "./deco";
import { mayCreateBlock } from "./structural";
import { parseTable, TableWidget } from "./tableWidget";
import { EditorView, Decoration, WidgetType, type DecorationSet } from "@codemirror/view";
import { StateField, type EditorState, type Range, type Transaction } from "@codemirror/state";
import {
  inside,
  lastPos,
  openBlock,
  openLineField,
  pushLineDecorations,
  pushLines,
  type PreviewLevel,
  type Sink,
} from "./marks";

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

const RULE = Decoration.replace({ block: true, widget: new RuleWidget(), atomic: true });

/** 表格按行加底色，一眼能看出边界。直观模式下整块已被替换，不能再加。 */
export function pushTableLines(sink: Sink, hideMarks: boolean): void {
  if (hideMarks) return;
  const { state, out, clip } = sink;
  const first = state.doc.lineAt(clip.from).number;
  const last = state.doc.lineAt(Math.min(clip.to, state.doc.length)).number;

  for (let number = first; number <= last; number++) {
    const line = state.doc.line(number);
    // 先看有没有竖线，再做正则：绝大多数行在这里就结束了
    if (!line.text.includes("|")) continue;
    if (/^\s*\|.*\|\s*$/.test(line.text)) {
      out.push(lineOf("cm-table-line").range(line.from));
    }
  }
}

/** 表格整块换成可编辑的真表格；混合模式仍显示源码。 */
function tableDecoration(state: EditorState, from: number, to: number): Range<Decoration> | null {
  const source = state.doc.sliceString(from, to);
  const data = parseTable(source);
  if (!data) return null;
  return Decoration.replace({
    block: true,
    widget: new TableWidget(data, from, to, source),
    atomic: true,
  }).range(from, to);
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
        if (!openBlock(state, node.from)) out.push(RULE.range(node.from, node.to));
        return;
      }
      if (node.name === "Table") {
        const deco = tableDecoration(state, node.from, node.to);
        if (deco) out.push(deco);
      }
    },
  });

  return Decoration.set(out, true);
}

/** 文档里有没有可能被替换成 widget 的块（表格、分割线）。
 *  没有的话，光标移动、普通打字都不需要重扫全文。 */
function touchesBlocks(set: DecorationSet, state: EditorState, line: number): boolean {
  if (set.size === 0) return false;
  if (line < 1 || line > state.doc.lines) return false;
  const target = state.doc.line(line);
  let hit = false;
  set.between(target.from, target.to, () => {
    hit = true;
  });
  return hit;
}

/** 光标离开的那一行 / 刚进入的那一行有没有块级装饰。 */
function blockAtCursor(
  value: DecorationSet,
  tr: Transaction,
  before: number,
  after: number,
): boolean {
  if (touchesBlocks(value, tr.startState, before) || touchesBlocks(value, tr.state, after)) {
    return true;
  }
  // 集合是空的：只有刚离开的那一行长得像块级结构，才可能刚长出一个块
  if (value.size !== 0 || before < 1 || before > tr.startState.doc.lines) return false;
  return /^\s*(\|.*\||-{3,}\s*$)/.test(tr.startState.doc.line(before).text);
}

/** 块级装饰：表格整块换成可编辑的表格，分割线画成线。 */
export function blockField(level: PreviewLevel): StateField<DecorationSet> {
  return StateField.define<DecorationSet>({
    create: (state) => buildBlocks(state, level),
    // 光标移开意味着那一行落定了，块级装饰要跟着重算一次
    update: (value, tr) => {
      const before = tr.startState.field(openLineField, false) ?? -1;
      const after = tr.state.field(openLineField, false) ?? -1;

      if (!tr.docChanged) {
        if (before === after) return value;
        // 只有"刚离开的那一行 / 刚进入的那一行"本身带着块级装饰时才需要重扫，
        // 否则光标在正文里走来走去不会改变任何块。
        return blockAtCursor(value, tr, before, after) ? buildBlocks(tr.state, level) : value;
      }

      // 这篇里没有表格也没有分割线，改动里又凑不出它们：重扫全文只会得到空集合。
      // 普通打字走的就是这条路，省掉一次整篇语法树遍历。
      if (!mayCreateBlock(tr)) return value.map(tr.changes);
      return buildBlocks(tr.state, level);
    },
    provide: (field) => EditorView.decorations.from(field),
  });
}

const CALLOUT = /\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i;

/** 引用块首行是不是 GitHub 提示块。 */
function calloutKind(state: EditorState, from: number): string | null {
  const match = CALLOUT.exec(state.doc.lineAt(from).text);
  return match ? match[1].toLowerCase() : null;
}

/** 引用块的行装饰：整段是一块纸，首尾行各收一个圆角。 */
function quoteLines(sink: Sink, first: number, last: number, kind: string | null): void {
  for (let number = first; number <= last; number++) {
    const line = sink.state.doc.line(number);
    if (!inside(line.from, sink.clip)) continue;
    const edge =
      number === first && number === last
        ? " cm-quote-first cm-quote-last"
        : number === first
          ? " cm-quote-first"
          : number === last
            ? " cm-quote-last"
            : "";
    const base = kind ? `cm-quote cm-callout cm-callout--${kind}` : "cm-quote";
    sink.out.push(lineOf(`${base}${edge}`).range(line.from));
  }
}

/** 直观模式把 [!TIP] 换成一个标签，正文里不再出现方括号。 */
function calloutBadge(sink: Sink, from: number, kind: string): void {
  const line = sink.state.doc.lineAt(from);
  const marker = /^\s*>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(line.text);
  if (!marker) return;
  const start = line.from + marker[0].indexOf("[");
  const end = line.from + marker[0].length;
  if (!inside(start, sink.clip) || !inside(end, sink.clip)) return;
  sink.out.push(Decoration.replace({ widget: new CalloutWidget(kind) }).range(start, end));
}

/** 块级节点：标题、引用、代码块、分割线、表格。返回 true 表示已处理。 */
interface BlockCtx extends Sink {
  hideMarks: boolean;
  /** 光标正停在标记里（正在打这几个字符），块级样式先别套上去 */
  pending: (from: number, to: number) => boolean;
}

function handleHeading(name: string, from: number, ctx: BlockCtx): boolean {
  const level = name.slice(-1);
  const mark = Number(level);
  // `##` 打完还没敲空格：字号先别顶上去，等空格把光标推出标记再套标题样式
  if (ctx.pending(from, from + mark)) return true;
  const line = ctx.state.doc.lineAt(from);
  if (inside(line.from, ctx.clip)) ctx.out.push(lineOf(`cm-h${level}`).range(line.from));
  return true;
}

function handleQuote(from: number, to: number, ctx: BlockCtx): boolean {
  const kind = calloutKind(ctx.state, from);
  const first = ctx.state.doc.lineAt(from).number;
  const last = ctx.state.doc.lineAt(lastPos(ctx.state, to)).number;
  quoteLines(ctx, first, last, kind);
  if (kind && ctx.hideMarks) calloutBadge(ctx, from, kind);
  return true;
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

/** 光标是否落在这一行上（含行尾）。用来决定围栏行要不要展开。 */
function cursorOn(state: EditorState, line: { from: number; to: number }): boolean {
  const head = state.selection.main.head;
  return head >= line.from && head <= line.to;
}

/** 代码块：围栏 ` ``` ` 还没闭合时整段按普通文本处理，闭合之后才成块。 */
function handleCodeBlock(from: number, to: number, ctx: BlockCtx): boolean {
  const { state } = ctx;
  // 缩进代码块没有围栏，不受"未闭合"规则影响
  const fenced = /^\s{0,3}(`{3,}|~{3,})/.test(state.doc.lineAt(from).text);
  if (fenced && !fenceClosed(state, from, to)) return true;

  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(lastPos(state, to)).number;
  const openLine = state.doc.line(first);
  // 光秃秃的一行 ``` 是"已经有语言栏但没写语言"，不是"正在敲围栏"。
  // 把它当成未落定，光标一停上去整块就散架：围栏那行掉到卡片外面，
  // 底下还是一张完整的代码卡——删掉语言标记后看到的就是这个。
  const bare = /^\s{0,3}(?:`{3,}|~{3,})\s*$/.test(openLine.text);
  // 围栏这一行还没落定（刚敲完三个反引号 / 正在补语言）：先不套代码块样式
  const typingFence =
    ctx.hideMarks && !bare && (ctx.pending(from, from + 3) || openBlock(state, from));

  // 首行是围栏且还在打：从第二行开始刷底色，圆角也先不加
  pushLines(ctx, typingFence ? first + 1 : first, last, "cm-code-line");
  if (typingFence) return true;

  const closeLine = state.doc.line(last);
  // 围栏行本身没有内容：收成卡片的一条边，别多占一整行空白。
  // 光标落上去时再展开，不然就没法编辑那一行了。
  const shutOpen = bare && !cursorOn(state, openLine);
  const shutClose = last > first && !cursorOn(state, closeLine);

  if (inside(openLine.from, ctx.clip)) {
    ctx.out.push(lineOf(shutOpen ? "cm-code-open is-shut" : "cm-code-open").range(openLine.from));
  }
  if (last > first && inside(closeLine.from, ctx.clip)) {
    ctx.out.push(
      lineOf(shutClose ? "cm-code-close is-shut" : "cm-code-close").range(closeLine.from),
    );
  }
  return true;
}

export function handleBlock(name: string, from: number, to: number, ctx: BlockCtx): boolean {
  if (name.startsWith("ATXHeading") || name.startsWith("SetextHeading")) {
    return handleHeading(name, from, ctx);
  }
  switch (name) {
    case "Blockquote":
      return handleQuote(from, to, ctx);
    case "FencedCode":
    case "CodeBlock":
      return handleCodeBlock(from, to, ctx);
    case "HorizontalRule":
      if (!ctx.hideMarks && !openBlock(ctx.state, from)) {
        pushLineDecorations(ctx, from, to, "cm-hr");
      }
      return true;
    default:
      return false;
  }
}

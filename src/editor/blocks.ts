import { syntaxTree } from "@codemirror/language";
import { frontMatterRange } from "./frontMatterField";
import { CalloutWidget } from "./callout";
import { HIDE, lineOf } from "./deco";
import type { FeatureMode } from "../app/features";
import type { SyntaxNode } from "@lezer/common";
import { extKindOf } from "../ext/blockSource";
import { pushExtBlocks } from "./extBlocks";
import { fenceClosed } from "./fence";
import { mayCreateBlock } from "./structural";
import { TableWidget } from "./table/view";
import type { TableLinkOptions } from "./table/inline";
import { notePathReader } from "./notePath";
import { wikiLinkHooks } from "./linkEdit";
import { parseGfm } from "./table/gfm";
import { htmlRevealField, isHtmlRevealed, revealHtml } from "./htmlReveal";
import { htmlBlockDecoration } from "./htmlBlock";
import { EditorView, Decoration, WidgetType, type DecorationSet } from "@codemirror/view";
import { StateField, type EditorState, type Range, type Transaction } from "@codemirror/state";
import {
  inside,
  lastPos,
  openBlock,
  openLineField,
  pushDiffLines,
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

/** 表格里的链接与正文同源：直观模式左键可改地址，混合模式只落光标；
 *  双链的解析与跳转由笔记侧通过 facet 注入，博客 / 简单模式没有这组能力。 */
function tableLinks(state: EditorState, level: PreviewLevel): TableLinkOptions {
  return {
    editable: level === "wysiwyg",
    path: state.facet(notePathReader)(),
    wiki: state.facet(wikiLinkHooks),
  };
}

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

/** 表格整块换成可编辑的真表格。两档"看得见排版"的视图都渲染：
 *  混合模式也把表格摊开，但每张表留一个「源码」开关（见 `bar.ts`）。 */
function tableDecoration(
  state: EditorState,
  from: number,
  to: number,
  links: TableLinkOptions,
): Range<Decoration> | null {
  // 正露着源码的表格不画 widget：用户要在原位改 `|` 或标签
  if (isHtmlRevealed(state, from, to)) return null;
  const source = state.doc.sliceString(from, to);
  const grid = parseGfm(source);
  if (!grid) return null;
  return Decoration.replace({
    block: true,
    widget: new TableWidget(grid, { syntax: "gfm", from, to, source, links }),
    atomic: true,
  }).range(from, to);
}

/** 块级装饰不能由 ViewPlugin 提供，必须是 StateField。 */
function buildBlocks(state: EditorState, level: PreviewLevel, mode: FeatureMode): DecorationSet {
  const out: Range<Decoration>[] = [];
  const front = frontMatterRange(state);
  // 表格在直观与混合两档都渲染成网格：源码形态没法"像 Word 那样改"
  const tables = level === "wysiwyg" || level === "hybrid";
  const links = tableLinks(state, level);

  syntaxTree(state).iterate({
    enter: (node) => {
      if (front && node.from >= front.from && node.to <= front.to) return;
      if (tables && node.name === "Table") {
        const deco = tableDecoration(state, node.from, node.to, links);
        if (deco) out.push(deco);
        return;
      }
      if (tables && node.name === "HTMLBlock") {
        const deco = htmlBlockDecoration(state, node.from, node.to, links);
        if (deco) out.push(deco);
        return;
      }
      if (level !== "wysiwyg") return;
      if (node.name === "HorizontalRule") {
        // 行尾还没回车：仍然是三个减号，等换行落定再画线
        if (!openBlock(state, node.from)) out.push(RULE.range(node.from, node.to));
        return;
      }
    },
  });

  // 公式 / 图表 / 白板：整块换成渲染结果，点击进可视化编辑器。
  // 混合模式也渲染：这几类块"看得见排版"才有意义，留着源码既不能看也不能点。
  if (level === "wysiwyg" || level === "hybrid") pushExtBlocks(state, mode, out);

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

/** 这一行的源码是不是一条分割线（`---`、`***`、`___`）。 */
function looksLikeRule(state: EditorState, line: number): boolean {
  if (line < 1 || line > state.doc.lines) return false;
  return /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(state.doc.line(line).text);
}

/** 这一行在不在扩展块里。光标停在块内时装饰被撤掉（露出源码），
 *  所以集合里查不到；光标离开时要靠源码判断"刚才那一行是不是块的一部分"，
 *  否则图表 / 白板块会一直停在源码状态，再也不变回渲染结果。 */
function insideExt(state: EditorState, line: number): boolean {
  if (line < 1 || line > state.doc.lines) return false;
  const target = state.doc.line(line).from;

  let node: SyntaxNode | null = syntaxTree(state).resolveInner(target, 1);
  while (node && node.name !== "FencedCode" && node.name !== "CodeBlock") node = node.parent;
  if (node && extKindOf(state.doc.lineAt(node.from).text)) return true;

  // `$$` 块不在语法树里：往上找最近的 `$$`，数奇偶。最多回溯 400 行，
  // 够覆盖常见公式块；再长就当作不在块里，最多多撤一次装饰。
  let open = false;
  for (let number = Math.max(1, line - 400); number < line; number++) {
    if (state.doc.line(number).text.trim() === "$$") open = !open;
  }
  return open;
}

/** 语法树刚被后台解析推进了一截。
 *
 *  大文件首帧只解析前一部分（解析器有时间预算），块级装饰是在首帧按当时的树建的：
 *  文末的分割线与表格根本没进树，装饰自然是空的。后台解析每推进一段会派发一个
 *  空事务，靠这一条把块级装饰补上——否则要等用户敲一次回车。 */
function treeGrew(tr: Transaction): boolean {
  return syntaxTree(tr.state) !== syntaxTree(tr.startState);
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
  // 分割线的装饰和光标有关：光标停在这一行上时线是被撤掉的（露出 --- 好让人改），
  // 集合里自然查不到它。所以还得按源码再看一眼——否则光标移开也不会把线画回来，
  // 非要在这一行再敲一次回车才行。
  if (looksLikeRule(tr.startState, before) || looksLikeRule(tr.state, after)) return true;
  return insideExt(tr.startState, before) || insideExt(tr.state, after);
}

/** 块级装饰：表格整块换成可编辑的表格，分割线画成线。 */
export function blockField(level: PreviewLevel, mode: FeatureMode): StateField<DecorationSet> {
  return StateField.define<DecorationSet>({
    create: (state) => buildBlocks(state, level, mode),
    // 光标移开意味着那一行落定了，块级装饰要跟着重算一次
    update: (value, tr) => {
      const before = tr.startState.field(openLineField, false) ?? -1;
      const after = tr.state.field(openLineField, false) ?? -1;

      // 露出 / 收起 HTML 源码：整块装饰要跟着换（widget ↔ 源码）。
      // 光标移走时字段自己清空，没有 effect，所以直接比字段值。
      if (
        tr.effects.some((effect) => effect.is(revealHtml)) ||
        tr.startState.field(htmlRevealField, false) !== tr.state.field(htmlRevealField, false)
      ) {
        return buildBlocks(tr.state, level, mode);
      }

      if (!tr.docChanged) {
        if (treeGrew(tr)) return buildBlocks(tr.state, level, mode);
        if (before === after) return value;
        // 只有"刚离开的那一行 / 刚进入的那一行"本身带着块级装饰时才需要重扫，
        // 否则光标在正文里走来走去不会改变任何块。
        return blockAtCursor(value, tr, before, after) ? buildBlocks(tr.state, level, mode) : value;
      }

      // 这篇里没有表格也没有分割线，改动里又凑不出它们：重扫全文只会得到空集合。
      // 普通打字走的就是这条路，省掉一次整篇语法树遍历。
      if (!mayCreateBlock(tr)) return value.map(tr.changes);
      return buildBlocks(tr.state, level, mode);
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

const QUOTE_LINES = new Map<string, Decoration>();

/** 引用行的装饰：把嵌套层级写进 `--quote-depth`，CSS 据此缩进并画出内层竖线。
 *  同一 class 但不同深度不能共用 `lineOf` 的缓存。 */
function quoteLineOf(depth: number, cls: string): Decoration {
  const key = `${depth}\u0000${cls}`;
  let deco = QUOTE_LINES.get(key);
  if (!deco) {
    deco = Decoration.line({ class: cls, attributes: { style: `--quote-depth: ${depth}` } });
    QUOTE_LINES.set(key, deco);
  }
  return deco;
}

/** 一行开头的 `>` 个数：嵌套引用的层级直接由源码决定，比语法树稳。 */
function quoteDepth(text: string): number {
  const match = /^\s{0,3}(?:>\s?)+/.exec(text);
  return match ? (match[0].match(/>/g) ?? []).length : 0;
}

/** 引用块的行装饰：整段是一块纸，首尾行各收一个圆角。
 *  只处理最外层 Blockquote（内层的行已经在 quoted 里），深度按每行 `>` 数算。 */
function quoteLines(
  sink: Sink,
  first: number,
  last: number,
  kind: string | null,
  quoted: Set<number>,
): void {
  let previous = 1;
  for (let number = first; number <= last; number++) {
    const line = sink.state.doc.line(number);
    quoted.add(number);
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
    const depth = quoteDepth(line.text) || previous;
    previous = depth;
    sink.out.push(quoteLineOf(depth, `${base}${edge}`).range(line.from));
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
  /** 已经被块级逻辑整段收起的起点：行内那套别再处理一遍 */
  hidden: Set<number>;
  /** 已经加过引用行装饰的行：嵌套 Blockquote 不重复处理 */
  quoted: Set<number>;
}

function handleHeading(name: string, from: number, ctx: BlockCtx): boolean {
  const level = name.slice(-1);
  const line = ctx.state.doc.lineAt(from);
  if (inside(line.from, ctx.clip)) ctx.out.push(lineOf(`cm-h${level}`).range(line.from));
  return true;
}

function handleQuote(from: number, to: number, ctx: BlockCtx): boolean {
  const kind = calloutKind(ctx.state, from);
  const first = ctx.state.doc.lineAt(from).number;
  if (ctx.quoted.has(first)) return true;
  const last = ctx.state.doc.lineAt(lastPos(ctx.state, to)).number;
  quoteLines(ctx, first, last, kind, ctx.quoted);
  if (kind && ctx.hideMarks) calloutBadge(ctx, from, kind);
  return true;
}

/** 围栏整段（含缩进后的三个反引号）换成零宽 widget，并登记起点：
 *  行内那套逻辑看到登记过的位置就不再自己处理，免得同一段叠两个替换装饰。
 *  光标停在围栏后面时也不露出来——删掉语言之后冒出来的 ``` 就是这么来的。 */
function hideFence(ctx: BlockCtx, line: { from: number; text: string }): void {
  const match = /^(\s{0,3})(`{3,}|~{3,})/.exec(line.text);
  if (!match) return;
  const start = line.from + match[1].length;
  ctx.out.push(HIDE.range(start, start + match[2].length));
  ctx.hidden.add(start);
}

/** 代码块：围栏 ` ``` ` 还没闭合时整段按普通文本处理，闭合之后才成块。
 *  闭合之后围栏本身一个字符都不显示：它只是卡片的顶边和底边。 */
function handleCodeBlock(from: number, to: number, ctx: BlockCtx): boolean {
  const { state } = ctx;
  // 缩进代码块没有围栏，不受"未闭合"规则影响
  const fenced = /^\s{0,3}(`{3,}|~{3,})/.test(state.doc.lineAt(from).text);
  if (fenced && !fenceClosed(state, from, to)) return true;

  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(lastPos(state, to)).number;
  pushLines(ctx, first, last, "cm-code-line");

  const openLine = state.doc.line(first);
  const closeLine = state.doc.line(last);
  const lang = /^\s{0,3}(?:`{3,}|~{3,})\s*(\S*)/.exec(openLine.text)?.[1]?.toLowerCase() ?? "";
  pushDiffLines(ctx, first, last, lang);
  // 混合模式要留着源码（只压暗），只有直观模式才把围栏收掉
  if (ctx.hideMarks) {
    hideFence(ctx, openLine);
    if (last > first) hideFence(ctx, closeLine);
  }

  // 没有语言的那一行只剩一条边：给它留 8px 高度，圆角才画得出来
  const bare = ctx.hideMarks && /^\s{0,3}(?:`{3,}|~{3,})\s*$/.test(openLine.text);
  if (inside(openLine.from, ctx.clip)) {
    ctx.out.push(lineOf(bare ? "cm-code-open is-shut" : "cm-code-open").range(openLine.from));
  }
  if (last > first && inside(closeLine.from, ctx.clip)) {
    ctx.out.push(
      lineOf(ctx.hideMarks ? "cm-code-close is-shut" : "cm-code-close").range(closeLine.from),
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
    case "LinkReference": {
      const line = ctx.state.doc.lineAt(from);
      if (inside(line.from, ctx.clip)) ctx.out.push(lineOf("cm-ref-def").range(line.from));
      return true;
    }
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

import { syntaxTree } from "@codemirror/language";
import { EditorView, ViewPlugin } from "@codemirror/view";
import type { PluginValue, ViewUpdate } from "@codemirror/view";
import type { ChangeSet, EditorState, Text } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";

/** 行首标记：`- ` / `* ` / `+ ` / `1. ` / `2) `。
 *  缩进、标记、标记后的空白都算进来，这一段的右边缘就是"抓取区"的边界。 */
const MARK = /^(\s*)([-*+]|\d+[.)])(\s+)/;

/** 有序条目的编号：只认数字与分隔符，重排时只换数字。 */
const ORDERED = /^(\s*)(\d+)([.)])(\s+)/;

/** 一个条目占的整段行：首行行首到末行行尾。子列表属于条目，跟着一起搬。 */
interface Block {
  from: number;
  to: number;
  last: number;
}

interface Drag extends Block {
  /** 父列表节点名（BulletList / OrderedList）：只往同类列表里放 */
  kind: string;
  /** 缩进：只跟同级的条目换位置，往子列表里塞的语义说不清 */
  indent: string;
  /** 标记结束的位置：没拖动就松手时，把光标放回正文开头 */
  markerEnd: number;
  startY: number;
  moved: boolean;
}

/** 落点：插到哪个位置、指示线画在哪一行的上下沿。 */
interface Drop {
  at: number;
  top: number;
}

function itemAt(state: EditorState, pos: number): SyntaxNode | null {
  const tree = syntaxTree(state);
  // 两个方向都试：指针停在条目末尾时，`side: 1` 会解析成"下一个块"，
  // 那一侧根本没有 ListItem；`side: -1` 才回到刚结束的这一条。
  for (const side of [1, -1] as const) {
    let node: SyntaxNode | null = tree.resolveInner(pos, side);
    while (node) {
      if (node.name === "ListItem") return node;
      node = node.parent;
    }
  }
  return null;
}

function blockOf(state: EditorState, item: SyntaxNode): Block {
  return {
    from: state.doc.lineAt(item.from).from,
    to: state.doc.lineAt(item.to).to,
    last: state.doc.lineAt(item.to).number,
  };
}

function indentOf(state: EditorState, item: SyntaxNode): string {
  const match = MARK.exec(state.doc.lineAt(item.from).text);
  return match ? match[1] : "";
}

/** 一处文本替换：把 [from, to) 换成 insert。 */
export interface Edit {
  from: number;
  to: number;
  insert: string;
}

/** 有序列表的一块：同缩进的连续条目，行号范围含各自的子内容。 */
export interface OrderedBlock {
  first: number;
  last: number;
  indent: string;
}

/** 行首缩进的宽度：用来判断"这一行是上一条的子内容"。 */
function depthOf(text: string): number {
  return text.length - text.trimStart().length;
}

/** pos 所在的有序列表块。
 *
 *  上下扩的时候，缩进更深的行（子列表、条目的续行）算这一块的内部，跟着一起跨过去；
 *  空行、缩进更浅的行、别的块都是边界——markdown 里空行本来就把列表断开。 */
export function orderedBlock(doc: Text, pos: number): OrderedBlock | null {
  const line = doc.lineAt(Math.max(0, Math.min(pos, doc.length)));
  const head = ORDERED.exec(line.text);
  if (!head) return null;
  const indent = head[1];
  const depth = indent.length;

  let first = line.number;
  while (first > 1) {
    const prev = doc.line(first - 1);
    if (!prev.text.trim()) break;
    if (depthOf(prev.text) > depth) {
      first -= 1;
      continue;
    }
    const mark = ORDERED.exec(prev.text);
    if (!mark || mark[1] !== indent) break;
    first -= 1;
  }

  let last = line.number;
  while (last < doc.lines) {
    const next = doc.line(last + 1);
    if (!next.text.trim()) break;
    if (depthOf(next.text) > depth) {
      last += 1;
      continue;
    }
    const mark = ORDERED.exec(next.text);
    if (!mark || mark[1] !== indent) break;
    last += 1;
  }

  return { first, last, indent };
}

/** 把这一块的编号按顺序重排，从 start 起。只换数字，缩进与分隔符原样留着。
 *  编号本来就对的行不出改动——空列表搬来搬去不该留下满屏 diff。 */
export function renumberBlock(doc: Text, block: OrderedBlock, start: number): Edit[] {
  const out: Edit[] = [];
  let number = start;
  for (let index = block.first; index <= block.last; index += 1) {
    const line = doc.line(index);
    const mark = ORDERED.exec(line.text);
    // 子列表的条目是另一块，行号范围里会碰到，跳过去别把它的编号也改了
    if (!mark || mark[1] !== block.indent) continue;
    const from = line.from + block.indent.length;
    const to = from + mark[2].length;
    if (mark[2] !== String(number)) out.push({ from, to, insert: String(number) });
    number += 1;
  }
  return out;
}

/** 一块的首号：`3.` 开头的列表重排后仍然从 3 起。 */
function startNumber(doc: Text, block: OrderedBlock | null): number {
  if (!block) return 1;
  const mark = ORDERED.exec(doc.line(block.first).text);
  return mark ? Number(mark[2]) : 1;
}

/** 落点常常停在"下一行的行首"（空白行），往回看一格才是目标列表。 */
function blockNear(doc: Text, pos: number): OrderedBlock | null {
  return orderedBlock(doc, pos) ?? (pos > 0 ? orderedBlock(doc, pos - 1) : null);
}

/** 搬动一段文本要改哪里：`[from, to)` 整段删掉，插到 `at`。
 *
 *  末尾那一行有换行就一起吃进来，否则插到别处会跟上一条粘成一行；文档最后一行
 *  没有换行，这时只搬正文。落点落在自己这一段里等于原地不动，返回 null。
 *  `anchor` 是搬完之后这一段在新文档里的起点，光标落在那儿。 */
export function movePlan(
  from: number,
  to: number,
  at: number,
  length: number,
): { cut: number; anchor: number; newline: boolean } | null {
  const newline = to < length;
  const cut = newline ? to + 1 : to;
  if (at >= from && at <= cut) return null;
  return { cut, newline, anchor: at > cut ? at - (cut - from) : at };
}

/** 列表条目拖动排序。
 *
 *  只在直观 / 混合模式里挂（源码模式是纯文本编辑，行号与语法色才是主角）。
 *  抓取区是行首那段标记——它本来就不是选字的常用起点，又正好在用户想抓的位置；
 *  正文上的按下仍然交给 CodeMirror 做选区。
 *
 *  拖动期间不改文档：落点用一条浮线表示，松手时一次事务完成"删 + 插"，
 *  所以撤销栈里是一步，光标也跟着搬过去。 */
class ListDrag implements PluginValue {
  private drag: Drag | null = null;
  private drop: Drop | null = null;
  private readonly indicator: HTMLDivElement;

  constructor(private readonly view: EditorView) {
    this.indicator = document.createElement("div");
    this.indicator.className = "cm-list-drop";
    this.indicator.hidden = true;
    view.dom.append(this.indicator);
    // 捕获阶段先拿到事件：拖动一旦成立，CodeMirror 不该再按"点了一下正文"处理
    view.contentDOM.addEventListener("pointerdown", this.down, true);
  }

  update(update: ViewUpdate): void {
    // 拖动期间文档被别处改了（撤销、外部重载）：这一趟作废，别把旧位置算到新文档上
    if (update.docChanged) this.stop();
  }

  destroy(): void {
    this.stop();
    this.view.contentDOM.removeEventListener("pointerdown", this.down, true);
    this.indicator.remove();
  }

  private down = (event: PointerEvent): void => {
    if (event.button !== 0 || this.drag) return;
    if (!this.view.state.facet(EditorView.editable)) return;
    const drag = this.grab(event);
    if (!drag) return;
    event.preventDefault();
    event.stopPropagation();
    this.drag = { ...drag, startY: event.clientY, moved: false };
    this.view.dom.classList.add("is-list-dragging");
    this.markDragged(drag, true);
    window.addEventListener("pointermove", this.move, true);
    window.addEventListener("pointerup", this.up, true);
    window.addEventListener("pointercancel", this.up, true);
  };

  /** 光标下是不是某一行的行首标记；是就返回这次拖动的范围。 */
  private grab(event: PointerEvent): Omit<Drag, "startY" | "moved"> | null {
    const state = this.view.state;
    const pos = this.view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos === null) return null;
    const item = itemAt(state, pos);
    if (!item) return null;
    const line = state.doc.lineAt(item.from);
    // 只在条目的首行抓：续行上没有标记，抓了也对不上"拖的是哪一条"
    if (state.doc.lineAt(pos).number !== line.number) return null;
    const match = MARK.exec(line.text);
    if (!match) return null;
    const markerEnd = line.from + match[0].length;
    const edge = this.view.coordsAtPos(markerEnd);
    // 抓取区到标记右边缘为止（再留 6px 容差）；正文上的按下还是选字
    if (edge && event.clientX > edge.left + 6) return null;
    const list = item.parent;
    if (!list) return null;
    return {
      ...blockOf(state, item),
      kind: list.name,
      indent: match[1],
      markerEnd,
    };
  }

  private move = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag) return;
    if (!drag.moved && Math.abs(event.clientY - drag.startY) < 4) return;
    drag.moved = true;
    this.show(this.target(event, drag));
  };

  /** 光标落在哪个同级条目上、插在它前面还是后面。 */
  private target(event: PointerEvent, drag: Drag): Drop | null {
    const state = this.view.state;
    const pos = this.view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos === null) return null;
    const item = itemAt(state, pos);
    if (!item || !item.parent) return null;
    if (item.parent.name !== drag.kind) return null;
    if (indentOf(state, item) !== drag.indent) return null;

    const block = blockOf(state, item);
    if (block.from === drag.from) return null;
    const line = state.doc.lineAt(pos);
    const rect = this.view.coordsAtPos(line.from);
    const before = !rect || event.clientY < (rect.top + rect.bottom) / 2;
    const at = before ? block.from : this.after(block);
    const edgeLine = before ? state.doc.lineAt(block.from) : state.doc.lineAt(block.to);
    const edge = this.view.coordsAtPos(before ? edgeLine.from : edgeLine.to);
    if (!edge) return null;
    return { at, top: before ? edge.top : edge.bottom };
  }

  /** 插到某一条之后：跨过它末尾的换行；已经在文档末尾就贴着末尾。 */
  private after(block: Block): number {
    return block.to < this.view.state.doc.length ? block.to + 1 : block.to;
  }

  private show(drop: Drop | null): void {
    this.drop = drop;
    if (!drop) {
      this.indicator.hidden = true;
      return;
    }
    const box = this.view.dom.getBoundingClientRect();
    const content = this.view.contentDOM.getBoundingClientRect();
    this.indicator.hidden = false;
    this.indicator.style.top = `${Math.round(drop.top - box.top - 1)}px`;
    this.indicator.style.left = `${Math.round(content.left - box.left)}px`;
    this.indicator.style.width = `${Math.round(content.width)}px`;
  }

  private up = (): void => {
    const drag = this.drag;
    const drop = this.drop;
    if (!drag) return;
    this.stop();
    if (!drag.moved) {
      // 只是点了一下标记：把光标放到正文开头，和点在这一行上一样
      this.view.dispatch({ selection: { anchor: drag.markerEnd } });
      this.view.focus();
      return;
    }
    if (drop) this.apply(drag, drop.at);
  };

  /** 一次事务里删掉整段、插到落点，再把受影响的有序列表重新编号。
   *  两批改动合成一个 ChangeSet：撤销是一步，编号也不会出现"先 2,3,1 再跳一下"。 */
  private apply(drag: Drag, at: number): void {
    const { state } = this.view;
    const plan = movePlan(drag.from, drag.to, at, state.doc.length);
    if (!plan) return;

    const text = state.doc.sliceString(drag.from, drag.to) + (plan.newline ? "\n" : "");
    const remove = { from: drag.from, to: plan.cut, insert: "" };
    const insert = { from: at, insert: text };
    const moved = state.changes(at < drag.from ? [insert, remove] : [remove, insert]);
    const after = moved.apply(state.doc);

    const numbers = this.numbers(state, drag, moved, after, { at, anchor: plan.anchor });
    const tail = state.changes(numbers);
    this.view.dispatch({
      changes: numbers.length > 0 ? moved.compose(tail) : moved,
      selection: { anchor: numbers.length > 0 ? tail.mapPos(plan.anchor, 1) : plan.anchor },
      scrollIntoView: true,
    });
  }

  /** 编号跟着位置走：落点那一块与来源那一块各重排一次。
   *  起始号取**搬之前**那块的首号，`3.` 开头的列表不会被压回 1；
   *  同一次搬动里两块可能是同一块（列表内换位），按首行去重。 */
  private numbers(
    state: EditorState,
    drag: Drag,
    moved: ChangeSet,
    after: Text,
    plan: { at: number; anchor: number },
  ): Edit[] {
    const spots = [
      { pos: plan.anchor, start: startNumber(state.doc, blockNear(state.doc, plan.at)) },
      {
        pos: moved.mapPos(drag.from, -1),
        start: startNumber(state.doc, orderedBlock(state.doc, drag.from)),
      },
    ];

    const out: Edit[] = [];
    const seen = new Set<number>();
    for (const spot of spots) {
      const block = orderedBlock(after, spot.pos);
      if (!block || seen.has(block.first)) continue;
      seen.add(block.first);
      out.push(...renumberBlock(after, block, spot.start));
    }
    return out.sort((a, b) => a.from - b.from);
  }

  private markDragged(block: Block, on: boolean): void {
    const state = this.view.state;
    for (let number = state.doc.lineAt(block.from).number; number <= block.last; number++) {
      this.lineElement(state.doc.line(number).from)?.classList.toggle("is-list-dragged", on);
    }
  }

  private lineElement(pos: number): HTMLElement | null {
    const { node } = this.view.domAtPos(pos, 1);
    const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
    return element?.closest<HTMLElement>(".cm-line") ?? null;
  }

  private stop(): void {
    this.drag = null;
    this.drop = null;
    this.indicator.hidden = true;
    this.view.dom.classList.remove("is-list-dragging");
    for (const el of this.view.dom.querySelectorAll(".is-list-dragged")) {
      el.classList.remove("is-list-dragged");
    }
    window.removeEventListener("pointermove", this.move, true);
    window.removeEventListener("pointerup", this.up, true);
    window.removeEventListener("pointercancel", this.up, true);
  }
}

export const listDrag = ViewPlugin.fromClass(ListDrag);

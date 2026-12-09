import { syntaxTree } from "@codemirror/language";
import { EditorView, ViewPlugin } from "@codemirror/view";
import type { PluginValue, ViewUpdate } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";

/** 行首标记：`- ` / `* ` / `+ ` / `1. ` / `2) `。
 *  缩进、标记、标记后的空白都算进来，这一段的右边缘就是"抓取区"的边界。 */
const MARK = /^(\s*)([-*+]|\d+[.)])(\s+)/;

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

  /** 一次事务里删掉整段再插到落点。落点在自己这一段里等于没动。 */
  private apply(drag: Drag, at: number): void {
    const { state } = this.view;
    const plan = movePlan(drag.from, drag.to, at, state.doc.length);
    if (!plan) return;

    const text = state.doc.sliceString(drag.from, drag.to) + (plan.newline ? "\n" : "");
    const remove = { from: drag.from, to: plan.cut, insert: "" };
    const insert = { from: at, insert: text };
    this.view.dispatch({
      changes: at < drag.from ? [insert, remove] : [remove, insert],
      selection: { anchor: plan.anchor },
      scrollIntoView: true,
    });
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

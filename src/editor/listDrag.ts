import { Decoration, EditorView, ViewPlugin, WidgetType } from "@codemirror/view";
import type { DecorationSet, PluginValue, ViewUpdate } from "@codemirror/view";
import { StateEffect, StateField } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { blockOf, indentOf, itemAt, markerWidth, movePlan, renumberAfterMove } from "./listOrder";
import type { Block } from "./listOrder";

interface Drag extends Block {
  /** 父列表节点名（BulletList / OrderedList）：只往同类列表里放 */
  kind: string;
  /** 缩进：只跟同级的条目换位置，往子列表里塞的语义说不清 */
  indent: string;
  /** 标记结束的位置：没拖动就松手时，把光标放回正文开头 */
  markerEnd: number;
  /** 抓住的那一点在条目内的纵向偏移：卡片跟着指针时保持这个偏移 */
  offsetY: number;
  startY: number;
  moved: boolean;
  /** 条目在屏幕上的高度：落点要占同样高的一块，其它条目才会真的让位 */
  height: number;
}

/** 落点的"洞"：高度与被拎起来的那一块相同，其它条目因此真的让位。
 *  松手前就看得到最终插在哪两行之间，不用盯着一条细线猜。 */
class GapWidget extends WidgetType {
  constructor(private readonly height: number) {
    super();
  }

  override eq(other: GapWidget): boolean {
    return other.height === this.height;
  }

  override get estimatedHeight(): number {
    return this.height;
  }

  override ignoreEvent(): boolean {
    return true;
  }

  override toDOM(): HTMLElement {
    const el = document.createElement("div");
    el.className = "cm-list-gap";
    el.style.height = `${this.height}px`;
    return el;
  }
}

/** 被拎起来的那一段原文：从排版流里收掉（高度归零），位置让给落点的洞。 */
class BlankWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }

  override get estimatedHeight(): number {
    return 0;
  }

  override ignoreEvent(): boolean {
    return true;
  }

  override toDOM(): HTMLElement {
    return document.createElement("div");
  }
}

/** 拖动期间挂在文档上的预览：原文收起来、落点开一个同高的洞。 */
interface Preview {
  from: number;
  to: number;
  gap: number;
  height: number;
}

const PREVIEW = StateEffect.define<Preview | null>();

function previewSet(preview: Preview | null): DecorationSet {
  if (!preview) return Decoration.none;
  return Decoration.set(
    [
      Decoration.replace({ block: true, widget: new BlankWidget() }).range(
        preview.from,
        preview.to,
      ),
      Decoration.widget({ block: true, widget: new GapWidget(preview.height), side: -1 }).range(
        preview.gap,
      ),
    ],
    true,
  );
}

/** 预览只改装饰、不改文档：撤销栈里仍然只有松手时那一步。 */
const previewField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(set, tr) {
    for (const effect of tr.effects) {
      if (effect.is(PREVIEW)) return previewSet(effect.value);
    }
    return tr.docChanged ? set.map(tr.changes) : set;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** 列表条目拖动排序。
 *
 *  只在直观 / 混合模式里挂（源码模式是纯文本编辑，行号与语法色才是主角）。
 *  抓取区是行首那段标记——它本来就不是选字的常用起点，又正好在用户想抓的位置；
 *  正文上的按下仍然交给 CodeMirror 做选区。
 *
 *  拖动期间不动文档：原文收进跟着指针走的卡片，落点开一个同高的洞，其它条目
 *  按洞让位，松手时一次事务完成"删 + 插 + 编号重排"。 */
class ListDrag implements PluginValue {
  private drag: Drag | null = null;
  private gap = 0;
  private ghost: HTMLDivElement | null = null;
  private lifting = false;
  /** 上次判定落点时指针的 y：位置没变就不重算，避免布局一变就来回跳 */
  private probedY = 0;

  constructor(private readonly view: EditorView) {
    // 捕获阶段先拿到事件：拖动一旦成立，CodeMirror 不该再按"点了一下正文"处理
    view.contentDOM.addEventListener("pointerdown", this.down, true);
  }

  update(update: ViewUpdate): void {
    // 拖动期间文档被别处改了（撤销、外部重载）：这一趟作废，预览也得收掉
    if (update.docChanged && this.drag) queueMicrotask(() => this.abort());
  }

  destroy(): void {
    this.end();
    this.view.contentDOM.removeEventListener("pointerdown", this.down, true);
  }

  private down = (event: PointerEvent): void => {
    if (event.button !== 0 || this.drag) return;
    if (!this.view.state.facet(EditorView.editable)) return;
    const grab = this.grab(event);
    if (!grab) return;
    event.preventDefault();
    event.stopPropagation();

    const top = this.view.coordsAtPos(grab.from);
    const bottom = this.view.coordsAtPos(grab.to, -1);
    this.drag = {
      ...grab,
      startY: event.clientY,
      offsetY: top ? event.clientY - top.top : 0,
      height: top && bottom ? Math.max(8, bottom.bottom - top.top) : 24,
      moved: false,
    };
    this.gap = grab.from;
    this.probedY = event.clientY;
    this.view.dom.classList.add("is-list-dragging");
    window.addEventListener("pointermove", this.move, true);
    window.addEventListener("pointerup", this.up, true);
    window.addEventListener("pointercancel", this.up, true);
  };

  /** 光标下是不是某一行的行首标记；是就返回这次拖动的范围。 */
  private grab(event: PointerEvent): Omit<Drag, "offsetY" | "startY" | "moved" | "height"> | null {
    const state = this.view.state;
    const pos = this.view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos === null) return null;
    const item = itemAt(state, pos);
    if (!item) return null;
    const line = state.doc.lineAt(item.from);
    // 只在条目的首行抓：续行上没有标记，抓了也对不上"拖的是哪一条"
    if (state.doc.lineAt(pos).number !== line.number) return null;
    const width = markerWidth(line.text);
    if (!width) return null;
    const markerEnd = line.from + width;
    const edge = this.view.coordsAtPos(markerEnd);
    // 抓取区到标记右边缘为止（再留 6px 容差）；正文上的按下还是选字
    if (edge && event.clientX > edge.left + 6) return null;
    const list = item.parent;
    if (!list) return null;
    return {
      ...blockOf(state, item),
      kind: list.name,
      indent: indentOf(state, item),
      markerEnd,
    };
  }

  private move = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag) return;
    if (!drag.moved) {
      if (Math.abs(event.clientY - drag.startY) < 4) return;
      drag.moved = true;
      // 先把卡片复制出来，再把原文从排版流里收掉
      this.lift(drag);
      this.show(event);
      this.preview();
    }
    this.show(event);
    // 布局刚变过，同一位置算出来的落点可能是旧值：指针没动就不再判一次
    if (Math.abs(event.clientY - this.probedY) < 6) return;
    this.probedY = event.clientY;
    const at = this.target(event, drag);
    if (at === null || at === this.gap) return;
    this.gap = at;
    this.preview();
  };

  /** 光标落在哪个同级条目上、插在它前面还是后面。 */
  private target(event: PointerEvent, drag: Drag): number | null {
    const state = this.view.state;
    const pos = this.view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos === null) return null;
    const item = itemAt(state, pos);
    // 落在列表外的空行上（拖到列表末尾最常见）：贴到上面那一条的后面
    if (!item) return this.below(pos, drag);
    if (!this.sibling(item, drag)) return null;
    const block = blockOf(state, item);
    if (block.from === drag.from) return null;
    const rect = this.view.coordsAtPos(state.doc.lineAt(pos).from);
    const before = !rect || event.clientY < (rect.top + rect.bottom) / 2;
    return before ? block.from : this.after(block);
  }

  /** 空行上的落点：取上一行所在的条目，插在它后面。 */
  private below(pos: number, drag: Drag): number | null {
    const state = this.view.state;
    const line = state.doc.lineAt(pos);
    if (line.number <= 1) return null;
    const item = itemAt(state, state.doc.line(line.number - 1).to);
    if (!item || !this.sibling(item, drag)) return null;
    const block = blockOf(state, item);
    return block.from === drag.from ? null : this.after(block);
  }

  /** 同类列表、同级缩进：换位的两个前提。 */
  private sibling(item: SyntaxNode, drag: Drag): boolean {
    const parent = item.parent;
    if (!parent || parent.name !== drag.kind) return false;
    return indentOf(this.view.state, item) === drag.indent;
  }

  /** 插到某一条之后：跨过它末尾的换行；已经在文档末尾就贴着末尾。 */
  private after(block: Block): number {
    return block.to < this.view.state.doc.length ? block.to + 1 : block.to;
  }

  /** 把这一段的 DOM 复制成一张跟着指针走的卡片。 */
  private lift(drag: Drag): void {
    const ghost = document.createElement("div");
    ghost.className = "cm-list-ghost";
    ghost.style.width = `${Math.round(this.view.contentDOM.getBoundingClientRect().width)}px`;
    for (const line of this.linesOf(drag.from, drag.to)) ghost.append(line.cloneNode(true));
    document.body.append(ghost);
    this.ghost = ghost;
    // 落点的洞按卡片的实际高度开：松手前看到的那块空位，就是卡片落下去的尺寸
    drag.height = Math.round(ghost.getBoundingClientRect().height);
  }

  private show(event: PointerEvent): void {
    if (!this.ghost) return;
    const left = this.view.contentDOM.getBoundingClientRect().left;
    const top = event.clientY - (this.drag?.offsetY ?? 0);
    this.ghost.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  private preview(): void {
    const drag = this.drag;
    if (!drag) return;
    this.lifting = true;
    this.view.dispatch({
      effects: PREVIEW.of({ from: drag.from, to: drag.to, gap: this.gap, height: drag.height }),
    });
  }

  private up = (): void => {
    const drag = this.drag;
    const gap = this.gap;
    if (!drag) return;
    this.end();
    if (!drag.moved) {
      // 只是点了一下标记：把光标放到正文开头，和点在这一行上一样
      this.view.dispatch({ selection: { anchor: drag.markerEnd }, effects: PREVIEW.of(null) });
      this.view.focus();
      return;
    }
    if (!this.apply(drag, gap)) this.clear();
  };

  /** 一次事务里删掉整段、插到落点，再把受影响的有序列表重新编号。
   *  两批改动合成一个 ChangeSet：撤销是一步，编号也不会出现"先 2,3,1 再跳一下"。 */
  private apply(drag: Drag, at: number): boolean {
    const { state } = this.view;
    const plan = movePlan(drag.from, drag.to, at, state.doc.length);
    if (!plan) return false;

    const text = state.doc.sliceString(drag.from, drag.to) + (plan.newline ? "\n" : "");
    const remove = { from: drag.from, to: plan.cut, insert: "" };
    const insert = { from: at, insert: text };
    const moved = state.changes(at < drag.from ? [insert, remove] : [remove, insert]);
    const after = moved.apply(state.doc);

    this.lifting = false;
    this.lifting = false;
    const numbers = renumberAfterMove(state, drag.from, moved, after, {
      at,
      anchor: plan.anchor,
    });
    const tail = state.changes(numbers);
    this.view.dispatch({
      changes: numbers.length > 0 ? moved.compose(tail) : moved,
      effects: PREVIEW.of(null),
      selection: { anchor: numbers.length > 0 ? tail.mapPos(plan.anchor, 1) : plan.anchor },
      scrollIntoView: true,
    });
    return true;
  }

  private linesOf(from: number, to: number): HTMLElement[] {
    const out: HTMLElement[] = [];
    const last = this.lineElement(to);
    let el = this.lineElement(from);
    while (el) {
      out.push(el);
      if (el === last) break;
      el = el.nextElementSibling instanceof HTMLElement ? el.nextElementSibling : null;
    }
    return out;
  }

  private lineElement(pos: number): HTMLElement | null {
    const { node } = this.view.domAtPos(pos, 1);
    const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
    return element?.closest<HTMLElement>(".cm-line") ?? null;
  }

  private clear(): void {
    if (!this.lifting) return;
    this.lifting = false;
    this.view.dispatch({ effects: PREVIEW.of(null) });
  }

  private abort(): void {
    if (!this.drag) return;
    this.end();
    this.clear();
  }

  /** 收掉卡片与监听，文档与预览留给 apply / clear。 */
  private end(): void {
    this.drag = null;
    this.ghost?.remove();
    this.ghost = null;
    this.view.dom.classList.remove("is-list-dragging");
    window.removeEventListener("pointermove", this.move, true);
    window.removeEventListener("pointerup", this.up, true);
    window.removeEventListener("pointercancel", this.up, true);
  }
}

export const listDrag = [previewField, ViewPlugin.fromClass(ListDrag)];

import { EditorView, ViewPlugin } from "@codemirror/view";
import type { PluginValue, ViewUpdate } from "@codemirror/view";
import { computeDrop, type DragInfo, type ListDrop } from "./listDrop";
import { PREVIEW, previewField } from "./listDragPreview";
import {
  blockOf,
  indentOf,
  indentUnit,
  itemAt,
  markerWidth,
  movePlan,
  reindent,
  renumberAfterMove,
} from "./listOrder";

interface Drag extends DragInfo {
  /** 标记结束的位置：没拖动就松手时，把光标放回正文开头 */
  markerEnd: number;
  /** 抓住的那一点在条目内的纵向偏移：卡片跟着指针时保持这个偏移 */
  offsetY: number;
  startY: number;
  moved: boolean;
  /** 条目在屏幕上的高度：落点要占同样高的一块，其它条目才会真的让位 */
  height: number;
}

function sameDrop(a: ListDrop | null, b: ListDrop | null): boolean {
  if (!a || !b) return a === b;
  return a.pos === b.pos && a.depth === b.depth;
}

/** 列表条目拖动排序 + 左右拖动调整嵌套层级。
 *
 *  只在直观 / 混合模式里挂。抓取区是行首那段标记；正文上的按下仍然交给
 *  CodeMirror 做选区。拖动期间不动文档：原文收进跟着指针走的卡片，落点开一个
 *  同高的洞，松手时一次事务完成"删 + 插 + 缩进调整 + 编号重排"。 */
class ListDrag implements PluginValue {
  private drag: Drag | null = null;
  private drop: ListDrop | null = null;
  private ghost: HTMLDivElement | null = null;
  private lifting = false;
  /** 上次判定落点时指针的位置：位置没变就不重算，避免布局一变就来回跳 */
  private probedX = 0;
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
      startX: event.clientX,
      startY: event.clientY,
      offsetY: top ? event.clientY - top.top : 0,
      height: top && bottom ? Math.max(8, bottom.bottom - top.top) : 24,
      moved: false,
    };
    this.drop = null;
    this.probedX = event.clientX;
    this.probedY = event.clientY;
    this.view.dom.classList.add("is-list-dragging");
    window.addEventListener("pointermove", this.move, true);
    window.addEventListener("pointerup", this.up, true);
    window.addEventListener("pointercancel", this.up, true);
  };

  /** 光标下是不是某一行的行首标记；是就返回这次拖动的范围。 */
  private grab(
    event: PointerEvent,
  ): Omit<Drag, "offsetY" | "startY" | "startX" | "moved" | "height"> | null {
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
    const kind = list.name;
    return {
      ...blockOf(state, item),
      kind,
      indent: indentOf(state, item),
      unit: indentUnit(kind),
      markerEnd,
    };
  }

  private move = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      drag.moved = true;
      this.lift(drag);
      this.probedX = Number.NEGATIVE_INFINITY;
      this.probedY = Number.NEGATIVE_INFINITY;
    }
    if (
      Math.abs(event.clientX - this.probedX) >= 4 ||
      Math.abs(event.clientY - this.probedY) >= 4
    ) {
      this.probedX = event.clientX;
      this.probedY = event.clientY;
      const next = computeDrop(this.view, event, drag);
      if (!sameDrop(next, this.drop)) {
        this.drop = next;
        this.preview();
      }
    }
    this.show(event);
  };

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
    const rect = this.view.contentDOM.getBoundingClientRect();
    const indentPx = this.drop?.indentPx ?? 0;
    const top = event.clientY - (this.drag?.offsetY ?? 0);
    this.ghost.style.width = `${Math.max(80, Math.round(rect.width - indentPx))}px`;
    this.ghost.style.transform = `translate(${Math.round(rect.left + indentPx)}px, ${Math.round(top)}px)`;
    this.ghost.dataset.hint = this.drop?.hint ?? "";
  }

  private preview(): void {
    const drag = this.drag;
    if (!drag) return;
    this.lifting = true;
    const drop = this.drop;
    if (!drop) {
      this.view.dispatch({ effects: PREVIEW.of(null) });
      return;
    }
    this.view.dispatch({
      effects: PREVIEW.of({
        from: drag.from,
        to: drag.to,
        gap: drop.pos,
        height: drag.height,
        indentPx: drop.indentPx,
        hint: drop.hint,
      }),
    });
  }

  private up = (): void => {
    const drag = this.drag;
    const drop = this.drop;
    if (!drag) return;
    this.end();
    if (!drag.moved) {
      // 只是点了一下标记：把光标放到正文开头，和点在这一行上一样
      this.view.dispatch({ selection: { anchor: drag.markerEnd }, effects: PREVIEW.of(null) });
      this.view.focus();
      return;
    }
    if (!drop || !this.apply(drag, drop)) this.clear();
  };

  /** 原地只改缩进（左右拖动、纵向位置没变）。 */
  private reindentInPlace(drag: Drag, drop: ListDrop): boolean {
    if (drop.indent === drag.indent) return false;
    const { state } = this.view;
    const text = reindent(state.doc.sliceString(drag.from, drag.to), drag.indent, drop.indent);
    const changes = state.changes({ from: drag.from, to: drag.to, insert: text });
    const after = changes.apply(state.doc);
    const anchor = drag.from + drop.indent.length;
    this.lifting = false;
    const numbers = renumberAfterMove(state, drag.from, changes, after, {
      at: drag.from,
      anchor,
    });
    const tail = state.changes(numbers);
    this.view.dispatch({
      changes: numbers.length > 0 ? changes.compose(tail) : changes,
      effects: PREVIEW.of(null),
      selection: { anchor: numbers.length > 0 ? tail.mapPos(anchor, 1) : anchor },
      scrollIntoView: true,
    });
    return true;
  }

  /** 一次事务里删掉整段、改缩进后插到落点，再把受影响的有序列表重新编号。
   *  两批改动合成一个 ChangeSet：撤销是一步，编号也不会出现"先 2,3,1 再跳一下"。 */
  private apply(drag: Drag, drop: ListDrop): boolean {
    if (drop.pos >= drag.from && drop.pos <= drag.to + 1) {
      return this.reindentInPlace(drag, drop);
    }
    const { state } = this.view;
    const plan = movePlan(drag.from, drag.to, drop.pos, state.doc.length);
    if (!plan) return false;

    const text =
      reindent(state.doc.sliceString(drag.from, drag.to), drag.indent, drop.indent) +
      (plan.newline ? "\n" : "");
    const remove = { from: drag.from, to: plan.cut, insert: "" };
    const insert = { from: drop.pos, insert: text };
    const moved = state.changes(drop.pos < drag.from ? [insert, remove] : [remove, insert]);
    const after = moved.apply(state.doc);

    this.lifting = false;
    const numbers = renumberAfterMove(state, drag.from, moved, after, {
      at: drop.pos,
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
    this.drop = null;
    this.ghost?.remove();
    this.ghost = null;
    this.view.dom.classList.remove("is-list-dragging");
    window.removeEventListener("pointermove", this.move, true);
    window.removeEventListener("pointerup", this.up, true);
    window.removeEventListener("pointercancel", this.up, true);
  }
}

export const listDrag = [previewField, ViewPlugin.fromClass(ListDrag)];

import { EditorView, ViewPlugin } from "@codemirror/view";
import type { PluginValue, ViewUpdate } from "@codemirror/view";
import { computeDrop, type DragInfo, type ListDrop } from "./listDrop";
import { PREVIEW, previewField, type Preview } from "./listDragPreview";
import { captureFlip, FlipAnimations, playFlip } from "./listFlip";
import { createGhost, placeGhost } from "./listGhost";
import { planListMove } from "./listMove";
import { blockOf, indentOf, indentUnit, itemAt, markerWidth, taskMarkerAt } from "./listOrder";

interface TaskClick {
  from: number;
  to: number;
  done: boolean;
}

interface Drag extends DragInfo {
  /** 标记结束的位置：没拖动就松手时，把光标放回正文开头 */
  markerEnd: number;
  /** 抓住的那一点在条目内的纵向偏移：卡片跟着指针时保持这个偏移 */
  offsetY: number;
  startY: number;
  moved: boolean;
  /** 条目在屏幕上的高度：落点要占同样高的一块，其它条目才会真的让位 */
  height: number;
  /** 按在任务方框上时记住 `[ ]` 的位置：没移动就松手当作勾选 */
  task: TaskClick | null;
}

const MOVE_THRESHOLD = 4;
const PROBE_DISTANCE = 4;
const PROBE_INTERVAL = 70;

function sameDrop(a: ListDrop | null, b: ListDrop | null): boolean {
  if (!a || !b) return a === b;
  return a.pos === b.pos && a.depth === b.depth;
}

function eventElement(event: PointerEvent): Element | null {
  return event.target instanceof Element ? event.target : null;
}

/** 列表条目拖动排序 + 左右拖动调整嵌套层级 + 任务方框点击勾选。
 *
 *  只在直观 / 混合模式里挂。抓取区是行首标记与任务方框；正文上的按下仍然交给
 *  CodeMirror 做选区。拖动期间不动文档：原文收进跟着指针走的卡片，落点开一个
 *  同高的洞，其它条目平滑让位，松手时一次事务完成"删 + 插 + 缩进 + 编号重排"。 */
class ListDrag implements PluginValue {
  private drag: Drag | null = null;
  private drop: ListDrop | null = null;
  private ghost: HTMLDivElement | null = null;
  private previewActive = false;
  private readonly flip = new FlipAnimations();
  private probeTimer: number | null = null;
  private pending: { x: number; y: number } | null = null;
  /** 上次判定落点的时间：防抖节流，避免快速划过时预览反复重排 */
  private lastProbeAt = 0;
  /** 上次判定落点时指针的位置：位置没变就不重算，避免布局一变就来回跳 */
  private probedX = Number.NEGATIVE_INFINITY;
  private probedY = Number.NEGATIVE_INFINITY;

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
    this.flip.cancel();
    this.view.contentDOM.removeEventListener("pointerdown", this.down, true);
  }

  private down = (event: PointerEvent): void => {
    if (event.button !== 0 || this.drag) return;
    if (!this.view.state.facet(EditorView.editable)) return;
    const grab = this.grab(event);
    if (!grab) return;
    event.preventDefault();
    event.stopPropagation();
    this.flip.cancel();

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
    this.probedX = Number.NEGATIVE_INFINITY;
    this.probedY = Number.NEGATIVE_INFINITY;
    this.lastProbeAt = 0;
    this.view.dom.classList.add("is-list-dragging");
    window.addEventListener("pointermove", this.move, true);
    window.addEventListener("pointerup", this.up, true);
    window.addEventListener("pointercancel", this.up, true);
    window.addEventListener("keydown", this.key, true);
  };

  /** 光标下是不是某一行的行首标记 / 任务方框；是就返回这次拖动的范围。 */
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

    const target = eventElement(event);
    const taskEl = target?.closest(".cm-task") ?? null;
    const marker = taskMarkerAt(line.text);
    if (taskEl && !marker) return null;
    if (!taskEl && !this.nearMarker(event, target, line.from + width)) return null;
    const list = item.parent;
    if (!list) return null;

    const kind = list.name;
    const task =
      taskEl && marker
        ? { from: line.from + marker.from, to: line.from + marker.to, done: marker.done }
        : null;
    return {
      ...blockOf(state, item),
      kind,
      indent: indentOf(state, item),
      unit: indentUnit(kind),
      markerEnd: line.from + width,
      task,
    };
  }

  private nearMarker(event: PointerEvent, target: Element | null, markerEnd: number): boolean {
    if (target?.closest(".cm-bullet, .cm-list-mark")) return true;
    const edge = this.view.coordsAtPos(markerEnd);
    // 抓取区到标记右边缘为止（再留 6px 容差）；正文上的按下还是选字
    return !edge || event.clientX <= edge.left + 6;
  }

  private move = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag) return;
    if (!drag.moved) {
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (Math.abs(dx) < MOVE_THRESHOLD && Math.abs(dy) < MOVE_THRESHOLD) return;
      drag.moved = true;
      const ghost = createGhost(this.view, drag);
      this.ghost = ghost.element;
      drag.height = ghost.height;
      this.probedX = Number.NEGATIVE_INFINITY;
      this.probedY = Number.NEGATIVE_INFINITY;
      this.lastProbeAt = 0;
    }
    this.show(event);
    this.scheduleProbe(event.clientX, event.clientY);
  };

  private show(event: PointerEvent): void {
    this.showAt(event.clientY);
  }

  private showAt(clientY: number): void {
    if (!this.ghost || !this.drag) return;
    placeGhost(this.ghost, this.view, {
      clientY,
      offsetY: this.drag.offsetY,
      indentPx: this.drop?.indentPx ?? 0,
      hint: this.drop?.hint ?? "",
    });
  }

  /** 落点判定做 70ms 节流 + 4px 位移阈值：指针划得再快也不会每个事件都重排。 */
  private scheduleProbe(x: number, y: number): void {
    this.pending = { x, y };
    if (this.probeTimer !== null) return;
    const elapsed = this.lastProbeAt === 0 ? PROBE_INTERVAL : performance.now() - this.lastProbeAt;
    const wait = Math.max(0, PROBE_INTERVAL - elapsed);
    if (wait === 0) {
      this.runProbe();
      return;
    }
    this.probeTimer = window.setTimeout(() => {
      this.probeTimer = null;
      this.runProbe();
    }, wait);
  }

  private runProbe(): void {
    const point = this.pending;
    this.pending = null;
    const drag = this.drag;
    if (!point || !drag) return;
    this.lastProbeAt = performance.now();
    if (
      Math.abs(point.x - this.probedX) < PROBE_DISTANCE &&
      Math.abs(point.y - this.probedY) < PROBE_DISTANCE
    ) {
      return;
    }
    this.probedX = point.x;
    this.probedY = point.y;
    const next = computeDrop(this.view, point.x, point.y, drag);
    if (sameDrop(next, this.drop)) return;
    this.drop = next;
    this.preview();
    this.showAt(point.y);
  }

  private preview(): void {
    const drag = this.drag;
    if (!drag) return;
    const drop = this.drop;
    if (!drop) {
      this.clear();
      return;
    }
    this.setPreview({
      from: drag.from,
      to: drag.to,
      gap: drop.pos,
      height: drag.height,
      indentPx: drop.indentPx,
      hint: drop.hint,
    });
    this.previewActive = true;
  }

  private setPreview(next: Preview | null): void {
    const before = captureFlip(this.view);
    this.flip.cancel();
    this.view.dispatch({ effects: PREVIEW.of(next) });
    playFlip(this.view, before, this.flip, next?.indentPx ?? null);
  }

  private clear(animate = true): void {
    if (!this.previewActive) {
      if (!animate) this.flip.cancel();
      return;
    }
    this.previewActive = false;
    if (!animate) {
      this.flip.cancel();
      this.view.dispatch({ effects: PREVIEW.of(null) });
      return;
    }
    this.setPreview(null);
  }

  private up = (): void => {
    const drag = this.drag;
    const drop = this.drop;
    if (!drag) return;
    this.end();
    try {
      if (!drag.moved) {
        this.click(drag);
        return;
      }
      if (!drop || !this.apply(drag, drop)) this.clear();
    } catch (error) {
      // 任何一步失手都要把预览收干净，不能把虚线框留在页面上
      this.clear(false);
      console.error("[talc] 列表拖动失败", error);
    }
  };

  private click(drag: Drag): void {
    if (drag.task) {
      this.view.dispatch({
        changes: {
          from: drag.task.from,
          to: drag.task.to,
          insert: drag.task.done ? "[ ]" : "[x]",
        },
        userEvent: "input",
      });
      return;
    }
    // 只是点了一下标记：把光标放到正文开头，和点在这一行上一样
    this.view.dispatch({ selection: { anchor: drag.markerEnd } });
    this.view.focus();
  }

  /** 一次事务完成删、插、缩进与编号重排；撤销是一步。 */
  private apply(drag: Drag, drop: ListDrop): boolean {
    const result = planListMove(this.view.state.doc, drag, drop);
    if (!result) return false;
    this.flip.cancel();
    this.view.dispatch({
      changes: result.changes,
      effects: PREVIEW.of(null),
      selection: { anchor: result.anchor },
      scrollIntoView: true,
    });
    this.previewActive = false;
    return true;
  }

  private key = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !this.drag) return;
    event.preventDefault();
    this.abort();
  };

  private abort(): void {
    if (!this.drag) return;
    this.end();
    this.clear(false);
  }

  /** 收掉卡片与监听，文档与预览留给 apply / clear。 */
  private end(): void {
    this.drag = null;
    this.drop = null;
    if (this.probeTimer !== null) {
      window.clearTimeout(this.probeTimer);
      this.probeTimer = null;
    }
    this.pending = null;
    this.ghost?.remove();
    this.ghost = null;
    this.view.dom.classList.remove("is-list-dragging");
    window.removeEventListener("pointermove", this.move, true);
    window.removeEventListener("pointerup", this.up, true);
    window.removeEventListener("pointercancel", this.up, true);
    window.removeEventListener("keydown", this.key, true);
  }
}

export const listDrag = [previewField, ViewPlugin.fromClass(ListDrag)];

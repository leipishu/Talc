import { boundsOf, type Scene, type SceneElement } from "../../ext/scene";
import { duplicateSelected, nudgeSelected, removeSelected, selectAll } from "./canvasActions";
import {
  createElement,
  drawTo,
  finishDraw,
  intersects,
  moveBy,
  normalizeRect,
  resizeElement,
  snapValue,
  type Handle,
  type Point,
} from "./canvasGeometry";
import type { CanvasCtx, Drag } from "./canvasTypes";

function pointOf(event: PointerEvent, board: HTMLDivElement | undefined, scene: Scene): Point {
  const svg = board?.querySelector("svg");
  const rect = (svg ?? board)?.getBoundingClientRect();
  if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
  return {
    x: ((event.clientX - rect.left) / rect.width) * scene.w,
    y: ((event.clientY - rect.top) / rect.height) * scene.h,
  };
}

/** 白板的指针与键盘交互：拖动、缩放、拉框、画图、快捷键。
 *  状态只有一份手势，放在实例上；所有几何计算都在 `canvasGeometry` 里。 */
export class PointerEngine {
  private gesture: Drag | null = null;

  constructor(private readonly ctx: CanvasCtx) {}

  down(event: PointerEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const board = this.ctx.board();
    board?.focus();
    board?.setPointerCapture(event.pointerId);
    const point = pointOf(event, board, this.ctx.model.scene());

    if (this.ctx.tool() !== "select") {
      this.startDraw(point);
      return;
    }
    const handle = target.closest<HTMLElement>("[data-handle]");
    if (handle) {
      this.startResize(handle, point);
      return;
    }
    this.startSelect(target.closest<HTMLElement>("[data-el]"), point, event.shiftKey);
  }

  move(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture) return;
    const scene = this.ctx.model.scene();
    const point = pointOf(event, this.ctx.board(), scene);
    if (gesture.mode === "marquee") {
      this.updateMarquee(gesture, point);
      return;
    }
    const elements = scene.elements.map((el, index) => this.transform(gesture, el, index, point));
    this.ctx.model.apply({ ...scene, elements });
  }

  up(event: PointerEvent): void {
    const gesture = this.gesture;
    this.gesture = null;
    const board = this.ctx.board();
    if (board?.hasPointerCapture(event.pointerId)) board.releasePointerCapture(event.pointerId);
    this.ctx.setMarquee(null);
    if (!gesture || gesture.mode === "marquee") return;

    if (gesture.mode === "draw") {
      const scene = this.ctx.model.scene();
      this.ctx.model.apply({
        ...scene,
        elements: scene.elements.map((el, index) =>
          index === gesture.index ? finishDraw(el) : el,
        ),
      });
      this.ctx.model.flush();
      return;
    }
    this.ctx.model.finish(gesture.origin);
  }

  key(event: KeyboardEvent): void {
    const mod = event.metaKey || event.ctrlKey;
    if (mod) {
      this.hotkey(event);
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      removeSelected(this.ctx);
      return;
    }
    if (event.key === "Escape") {
      this.ctx.setSelected([]);
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    const moves: Record<string, [number, number] | undefined> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    nudgeSelected(this.ctx, move[0], move[1]);
  }

  private hotkey(event: KeyboardEvent): void {
    const key = event.key.toLowerCase();
    if (key === "z") {
      event.preventDefault();
      if (event.shiftKey) this.ctx.model.redo();
      else this.ctx.model.undo();
      return;
    }
    if (key === "y") {
      event.preventDefault();
      this.ctx.model.redo();
      return;
    }
    if (key === "a") {
      event.preventDefault();
      selectAll(this.ctx);
      return;
    }
    if (key === "d") {
      event.preventDefault();
      duplicateSelected(this.ctx);
    }
  }

  private startResize(handle: HTMLElement, point: Point): void {
    const index = Number(handle.dataset.el);
    const id = handle.dataset.handle;
    const origin = this.ctx.model.scene();
    if (!origin.elements[index] || !id) return;
    this.ctx.model.history.push(origin);
    this.ctx.setSelected([index]);
    this.gesture = {
      mode: "resize",
      start: point,
      origin,
      index,
      handle: id as Handle,
    };
  }

  private startSelect(hit: HTMLElement | null, point: Point, shift: boolean): void {
    const index = hit?.dataset.el === undefined ? -1 : Number(hit.dataset.el);
    if (index < 0) {
      const base = shift ? this.ctx.selected() : [];
      this.ctx.setSelected(base);
      this.gesture = {
        mode: "marquee",
        start: point,
        origin: this.ctx.model.scene(),
        index: -1,
        base,
      };
      this.ctx.setMarquee({ x: point.x, y: point.y, w: 0, h: 0 });
      return;
    }

    const current = this.ctx.selected();
    let next = [index];
    if (shift) {
      next = current.includes(index)
        ? current.filter((item) => item !== index)
        : [...current, index];
    } else if (current.includes(index)) {
      next = current;
    }
    this.ctx.setSelected(next);
    if (!next.includes(index)) return;

    const origin = this.ctx.model.scene();
    this.ctx.model.history.push(origin);
    this.gesture = { mode: "move", start: point, origin, index };
  }

  private startDraw(point: Point): void {
    const model = this.ctx.model;
    const before = model.scene();
    const at = {
      x: snapValue(point.x, this.ctx.snap()),
      y: snapValue(point.y, this.ctx.snap()),
    };
    const element = createElement(this.ctx.tool(), at, this.ctx.color());
    model.history.push(before);
    model.apply({ ...before, elements: [...before.elements, element] });
    this.gesture = {
      mode: "draw",
      start: at,
      origin: model.scene(),
      index: before.elements.length,
    };
    this.ctx.setSelected([before.elements.length]);
    if (this.ctx.tool() === "text") queueMicrotask(this.ctx.focusLabel);
  }

  private transform(gesture: Drag, el: SceneElement, index: number, point: Point): SceneElement {
    if (gesture.mode === "move") {
      if (!this.ctx.selected().includes(index)) return el;
      const base = gesture.origin.elements[index] ?? el;
      const dx = point.x - gesture.start.x;
      const dy = point.y - gesture.start.y;
      const snap = this.ctx.snap();
      return moveBy(base, snap ? snapValue(dx, true) : dx, snap ? snapValue(dy, true) : dy);
    }
    if (gesture.mode === "resize" && index === gesture.index) {
      const base = gesture.origin.elements[index] ?? el;
      return resizeElement(base, gesture.handle ?? "se", point, this.ctx.snap());
    }
    if (gesture.mode === "draw" && index === gesture.index) {
      const base = gesture.origin.elements[index] ?? el;
      return drawTo(base, {
        x: snapValue(point.x, this.ctx.snap()),
        y: snapValue(point.y, this.ctx.snap()),
      });
    }
    return el;
  }

  private updateMarquee(gesture: Drag, point: Point): void {
    const rect = normalizeRect(gesture.start, point);
    this.ctx.setMarquee(rect);
    const hits = this.ctx.model
      .scene()
      .elements.map((el, index) => (intersects(boundsOf(el), rect) ? index : -1))
      .filter((index) => index >= 0);
    const base = gesture.base ?? [];
    this.ctx.setSelected(base.length > 0 ? [...new Set([...base, ...hits])] : hits);
  }
}

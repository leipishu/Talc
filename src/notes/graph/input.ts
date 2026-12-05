import type { GraphMessage } from "./graph.worker";
import type { Engine } from "./canvas";
import { requestDraw } from "./canvas";

/** 画布上的指针交互：平移、缩放、拖节点、点击打开、右键菜单。
 *
 *  与 `canvas.ts` 分开是因为两边的"状态"不同：那边管坐标与相机，这边只把
 *  指针事件翻译成对坐标的修改。拖拽抖动那几条规则都集中在 `pointerMove` 与
 *  `handlePositions` 的配合上，放在一起才看得出因果。 */

const MIN_K = 0.15;
const MAX_K = 4;

export function toWorld(
  engine: Engine,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const box = engine.canvas.getBoundingClientRect();
  return {
    x: (clientX - box.left - engine.view.tx) / engine.view.k,
    y: (clientY - box.top - engine.view.ty) / engine.view.k,
  };
}

export function hitTest(engine: Engine, clientX: number, clientY: number): number {
  const box = engine.canvas.getBoundingClientRect();
  const x = clientX - box.left;
  const y = clientY - box.top;
  let best = -1;
  let bestDist = 14;
  for (let i = 0; i < engine.px.length; i++) {
    const dist = Math.hypot(
      engine.px[i] * engine.view.k + engine.view.tx - x,
      engine.py[i] * engine.view.k + engine.view.ty - y,
    );
    if (dist < bestDist) {
      best = i;
      bestDist = dist;
    }
  }
  return best;
}

export function pointerDown(engine: Engine, event: PointerEvent): void {
  // 只认左键：右键要出菜单，不能被当成"按下 → 抬起 = 点击打开"
  if (event.button !== 0) return;
  engine.canvas.setPointerCapture(event.pointerId);
  engine.camera = null;

  const index = hitTest(engine, event.clientX, event.clientY);
  if (index < 0) {
    engine.drag = {
      mode: "pan",
      index: -1,
      x: event.clientX,
      y: event.clientY,
      ox: 0,
      oy: 0,
      wx: 0,
      wy: 0,
      moved: false,
    };
    engine.userMoved = true;
    return;
  }

  // 记下指针与节点中心的偏移：按下时直接把节点挪到指针上会"跳一下"，
  // 越是在节点边缘按下，跳得越明显
  const world = toWorld(engine, event.clientX, event.clientY);
  const wx = engine.px[index];
  const wy = engine.py[index];
  engine.drag = {
    mode: "node",
    index,
    x: event.clientX,
    y: event.clientY,
    ox: wx - world.x,
    oy: wy - world.y,
    wx,
    wy,
    moved: false,
  };
  engine.worker?.postMessage({ type: "pin", index, x: wx, y: wy } satisfies GraphMessage);
}

export function pointerMove(engine: Engine, event: PointerEvent): void {
  const drag = engine.drag;
  if (!drag) {
    const index = hitTest(engine, event.clientX, event.clientY);
    if (index !== engine.hover) {
      engine.hover = index;
      requestDraw(engine);
    }
    return;
  }

  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
  drag.x = event.clientX;
  drag.y = event.clientY;

  if (drag.mode === "pan") {
    engine.view.tx += dx;
    engine.view.ty += dy;
    requestDraw(engine);
    return;
  }

  engine.userMoved = true;
  const world = toWorld(engine, event.clientX, event.clientY);
  // 节点跟着指针走，但保留按下时的偏移——不能把节点中心吸到光标上
  drag.wx = world.x + drag.ox;
  drag.wy = world.y + drag.oy;
  engine.px[drag.index] = drag.wx;
  engine.py[drag.index] = drag.wy;
  engine.worker?.postMessage({
    type: "pin",
    index: drag.index,
    x: drag.wx,
    y: drag.wy,
  } satisfies GraphMessage);
  requestDraw(engine);
}

export function pointerUp(engine: Engine, event: PointerEvent): void {
  const drag = engine.drag;
  if (!drag) return;
  engine.drag = null;

  if (drag.mode === "node") {
    // 先补一次 pin 再放开：中间可能因为丢帧少发了最后一帧，
    // 直接 release 会让节点弹回上一帧的位置
    engine.worker?.postMessage({
      type: "pin",
      index: drag.index,
      x: drag.wx,
      y: drag.wy,
    } satisfies GraphMessage);
    engine.worker?.postMessage({ type: "release", index: drag.index } satisfies GraphMessage);
    // 没拖动就是一次点击：打开对应笔记
    if (!drag.moved) engine.props.onOpen(engine.props.nodes[drag.index].id);
  }

  if (engine.canvas.hasPointerCapture(event.pointerId)) {
    engine.canvas.releasePointerCapture(event.pointerId);
  }
}

export function wheel(engine: Engine, event: WheelEvent): void {
  event.preventDefault();
  const box = engine.canvas.getBoundingClientRect();
  const x = event.clientX - box.left;
  const y = event.clientY - box.top;
  const k = Math.max(MIN_K, Math.min(MAX_K, engine.view.k * Math.exp(-event.deltaY * 0.0015)));
  const worldX = (x - engine.view.tx) / engine.view.k;
  const worldY = (y - engine.view.ty) / engine.view.k;
  engine.view.k = k;
  engine.view.tx = x - worldX * k;
  engine.view.ty = y - worldY * k;
  engine.userMoved = true;
  engine.camera = null;
  requestDraw(engine);
}

export function doubleClick(engine: Engine, event: MouseEvent): void {
  const index = hitTest(engine, event.clientX, event.clientY);
  if (index >= 0) engine.props.onLocal(engine.props.nodes[index].id);
}

/** 右键：点在节点上交给菜单，点在空白处不拦（浏览器菜单在桌面端也无害）。 */
export function contextMenu(engine: Engine, event: MouseEvent): void {
  const index = hitTest(engine, event.clientX, event.clientY);
  if (index < 0) return;
  event.preventDefault();
  engine.props.onMenu(engine.props.nodes[index].id, event.clientX, event.clientY);
}

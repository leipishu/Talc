import type { GraphEdge, GraphNode } from "../../ipc/notes";
import { drawGraph, groupOf, readTheme } from "./draw";
import type { GraphTheme } from "./draw";
import type { GraphMessage, PositionsMessage } from "./graph.worker";
import { loadPositions, savePositions } from "./positions";
import { workspace } from "../store/workspace";

const MIN_K = 0.15;
const MAX_K = 4;
const ALPHA_MIN = 0.008;

export interface CanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  centerId: string | null;
  onOpen: (id: string) => void;
  onLocal: (id: string) => void;
}

interface DragState {
  mode: "pan" | "node";
  index: number;
  x: number;
  y: number;
  moved: boolean;
}

/** 画布的运行状态。位置与变换放普通字段而不是信号：
 *  每帧都要读，走响应式等于为 1000 个浮点数建依赖。 */
export interface Engine {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  props: CanvasProps;
  worker: Worker | null;
  theme: GraphTheme;
  group: Int8Array;
  px: Float32Array<ArrayBufferLike>;
  py: Float32Array<ArrayBufferLike>;
  alpha: number;
  fitted: boolean;
  /** 布局收敛后再 fit 一次；用户动过视角就不再抢 */
  settled: boolean;
  userMoved: boolean;
  frame: number;
  drag: DragState | null;
  hover: number;
  center: number;
  view: { k: number; tx: number; ty: number };
  size: { w: number; h: number };
}

export function createEngine(canvas: HTMLCanvasElement, props: CanvasProps): Engine {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d context unavailable");
  const worker = new Worker(new URL("./graph.worker.ts", import.meta.url), { type: "module" });
  return {
    canvas,
    ctx,
    props,
    worker,
    theme: readTheme(canvas),
    group: new Int8Array(0),
    px: new Float32Array(0),
    py: new Float32Array(0),
    alpha: 1,
    fitted: false,
    settled: false,
    userMoved: false,
    frame: 0,
    drag: null,
    hover: -1,
    center: -1,
    view: { k: 1, tx: 0, ty: 0 },
    size: { w: 0, h: 0 },
  };
}

export function requestDraw(engine: Engine): void {
  if (engine.frame) return;
  engine.frame = requestAnimationFrame(() => {
    engine.frame = 0;
    paint(engine);
  });
}

export function paint(engine: Engine): void {
  drawGraph({
    ctx: engine.ctx,
    nodes: engine.props.nodes,
    edges: engine.props.edges,
    x: engine.px,
    y: engine.py,
    group: engine.group,
    theme: engine.theme,
    view: engine.view,
    hover: engine.hover,
    center: engine.center,
    width: engine.size.w,
    height: engine.size.h,
  });
}

/** 把整张图放进可视区。布局收敛后的第一次绘制做一次就够。 */
export function fit(engine: Engine): void {
  const { px, py, size, view } = engine;
  if (px.length === 0) return;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < px.length; i++) {
    minX = Math.min(minX, px[i]);
    minY = Math.min(minY, py[i]);
    maxX = Math.max(maxX, px[i]);
    maxY = Math.max(maxY, py[i]);
  }
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);
  const k = Math.min(size.w / spanX, size.h / spanY) * 0.82;
  view.k = Math.max(MIN_K, Math.min(MAX_K, k));
  view.tx = size.w / 2 - ((minX + maxX) / 2) * view.k;
  view.ty = size.h / 2 - ((minY + maxY) / 2) * view.k;
  engine.fitted = true;
  requestDraw(engine);
}

export function resize(engine: Engine): void {
  const box = engine.canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  engine.size.w = box.width;
  engine.size.h = box.height;
  engine.canvas.width = Math.round(box.width * dpr);
  engine.canvas.height = Math.round(box.height * dpr);
  engine.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!engine.fitted) fit(engine);
  else requestDraw(engine);
}

/** 数据变了就重新布局：旧的坐标对新节点没有意义。 */
export function startSim(engine: Engine): void {
  const { props, worker } = engine;
  if (!worker) return;
  const index = new Map<string, number>();
  props.nodes.forEach((node, i) => index.set(node.id, i));
  const edges: [number, number][] = [];
  for (const edge of props.edges) {
    const a = index.get(edge.source);
    const b = index.get(edge.target);
    if (a !== undefined && b !== undefined) edges.push([a, b]);
  }

  engine.group = Int8Array.from(
    props.nodes.map((node) => groupOf(node, engine.theme.groups.length)),
  );
  engine.center = props.centerId ? props.nodes.findIndex((node) => node.id === props.centerId) : -1;
  engine.fitted = false;
  engine.settled = false;
  engine.userMoved = false;
  engine.alpha = 1;

  const message: GraphMessage = {
    type: "start",
    ids: props.nodes.map((node) => node.id),
    edges,
    cached: loadPositions(workspace.vault ?? ""),
  };
  worker.postMessage(message);
}

export function handlePositions(engine: Engine, message: PositionsMessage): void {
  engine.px = message.x;
  engine.py = message.y;
  engine.alpha = message.alpha;

  // 第一帧按撒点位置 fit，收敛后再 fit 一次：布局会把节点推得更开，
  // 只 fit 一次的话边缘节点会跑到视口外。用户一旦自己缩放/平移就不再抢。
  if (!engine.fitted || (!engine.userMoved && !engine.settled && engine.alpha <= ALPHA_MIN)) {
    if (engine.alpha <= ALPHA_MIN) engine.settled = true;
    fit(engine);
  } else {
    requestDraw(engine);
  }

  if (engine.alpha <= ALPHA_MIN) {
    savePositions(
      workspace.vault ?? "",
      engine.props.nodes.map((node) => node.id),
      engine.px,
      engine.py,
    );
  }
}

function toWorld(engine: Engine, clientX: number, clientY: number): { x: number; y: number } {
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
  engine.canvas.setPointerCapture(event.pointerId);
  const index = hitTest(engine, event.clientX, event.clientY);
  if (index >= 0) {
    const world = toWorld(engine, event.clientX, event.clientY);
    engine.drag = { mode: "node", index, x: event.clientX, y: event.clientY, moved: false };
    const pin: GraphMessage = { type: "pin", index, x: world.x, y: world.y };
    engine.worker?.postMessage(pin);
    return;
  }
  engine.drag = { mode: "pan", index: -1, x: event.clientX, y: event.clientY, moved: false };
  engine.userMoved = true;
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
  } else {
    engine.userMoved = true;
    const world = toWorld(engine, event.clientX, event.clientY);
    engine.px[drag.index] = world.x;
    engine.py[drag.index] = world.y;
    const pin: GraphMessage = { type: "pin", index: drag.index, x: world.x, y: world.y };
    engine.worker?.postMessage(pin);
  }
  requestDraw(engine);
}

export function pointerUp(engine: Engine, event: PointerEvent): void {
  const drag = engine.drag;
  if (!drag) return;
  engine.drag = null;
  if (drag.mode === "node") {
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
  requestDraw(engine);
}

export function doubleClick(engine: Engine, event: MouseEvent): void {
  const index = hitTest(engine, event.clientX, event.clientY);
  if (index >= 0) engine.props.onLocal(engine.props.nodes[index].id);
}

export function dispose(engine: Engine): void {
  engine.worker?.postMessage({ type: "stop" } satisfies GraphMessage);
  engine.worker?.terminate();
  engine.worker = null;
  if (engine.frame) cancelAnimationFrame(engine.frame);
  engine.frame = 0;
}

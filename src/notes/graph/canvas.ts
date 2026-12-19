import type { GraphEdge, GraphNode } from "../../ipc/notes";
import { drawGraph, groupOf, readTheme } from "./draw";
import type { GraphTheme } from "./draw";
import type { GraphMessage, PositionsMessage } from "./graph.worker";
import { loadPositions, savePositions } from "./positions";

const MIN_K = 0.15;
const MAX_K = 4;
const ALPHA_MIN = 0.008;
/** 高亮脉冲的时长：够看清，又不至于让人等它结束 */
const PING_MS = 1100;
const CAMERA_MS = 320;

export interface CanvasProps {
  /** 位置缓存按库根分开；图谱引擎不再直接读笔记模式的 workspace store */
  root: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  centerId: string | null;
  /** 当前正在编辑的笔记（库内相对路径），画一圈常驻高亮 */
  activeId: string | null;
  onOpen: (id: string) => void;
  onLocal: (id: string) => void;
  onMenu: (id: string, x: number, y: number) => void;
}

interface DragState {
  mode: "pan" | "node";
  index: number;
  x: number;
  y: number;
  /** 指针与节点中心的偏移 */
  ox: number;
  oy: number;
  /** 节点当前应处的世界坐标：Worker 的坐标会滞后一帧，渲染以它为准 */
  wx: number;
  wy: number;
  moved: boolean;
}

interface Camera {
  fromTx: number;
  fromTy: number;
  toTx: number;
  toTy: number;
  start: number;
  dur: number;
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
  /** 当前笔记的节点下标；-1 表示不在图里 */
  active: number;
  ping: { index: number; start: number } | null;
  camera: Camera | null;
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
    active: -1,
    ping: null,
    camera: null,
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

/** 相机缓动：把目标节点送到视口中央，而不是瞬移过去。 */
function stepCamera(engine: Engine): boolean {
  const camera = engine.camera;
  if (!camera) return false;
  const t = Math.min(1, (performance.now() - camera.start) / camera.dur);
  const eased = 1 - (1 - t) ** 3;
  engine.view.tx = camera.fromTx + (camera.toTx - camera.fromTx) * eased;
  engine.view.ty = camera.fromTy + (camera.toTy - camera.fromTy) * eased;
  if (t >= 1) engine.camera = null;
  return engine.camera !== null;
}

function pingProgress(engine: Engine): number | null {
  const ping = engine.ping;
  if (!ping) return null;
  const t = (performance.now() - ping.start) / PING_MS;
  if (t >= 1) {
    engine.ping = null;
    return null;
  }
  return t;
}

export function paint(engine: Engine): void {
  const animating = stepCamera(engine);
  const ping = pingProgress(engine);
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
    active: engine.active,
    ping,
    width: engine.size.w,
    height: engine.size.h,
  });
  // 脉冲与相机是"有时间的行为"：画完这一帧还得再来一帧，否则会停在半路
  if (animating || ping !== null) requestDraw(engine);
}

/** 把整张图放进可视区。布局收敛后的第一次绘制做一次就够。 */
export function fit(engine: Engine): void {
  const { px, py, size, view } = engine;
  if (px.length === 0) return;
  // fit 是"整张图"的口径，与"把某一篇挪到中央"的相机互斥：
  // 两个都活着会每帧互相覆盖，最后停在两者之间的某个位置
  engine.camera = null;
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

function indexOf(engine: Engine, id: string | null): number {
  if (!id) return -1;
  return engine.props.nodes.findIndex((node) => node.id === id);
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
  engine.center = indexOf(engine, props.centerId);
  engine.active = indexOf(engine, props.activeId);
  engine.ping = null;
  engine.camera = null;
  engine.fitted = false;
  engine.settled = false;
  engine.userMoved = false;
  engine.alpha = 1;

  const message: GraphMessage = {
    type: "start",
    ids: props.nodes.map((node) => node.id),
    edges,
    cached: loadPositions(props.root),
  };
  worker.postMessage(message);
}

/** 高亮某个节点：常驻一圈高亮 + 一次扩散脉冲，必要时把相机挪过去。
 *
 *  "必要时"指节点不在视口中部的舒适区——已经在眼前就只脉冲，
 *  否则每点一次侧栏，视角都会被抢走，反而看不清别的。 */
export function highlightNode(engine: Engine, index: number, center: boolean): void {
  engine.active = index;
  if (index < 0) {
    engine.ping = null;
    requestDraw(engine);
    return;
  }

  engine.ping = { index, start: performance.now() };
  // 坐标还没到（刚挂载）或这个节点不在当前这批坐标里：只记下高亮，
  // 相机等第一次 fit 之后再说——拿 (0,0) 算出来的中心是错的
  const ready = index < engine.px.length;
  if (center && ready && !engine.drag) {
    const { px, py, view, size } = engine;
    const sx = px[index] * view.k + view.tx;
    const sy = py[index] * view.k + view.ty;
    const marginX = size.w * 0.24;
    const marginY = size.h * 0.24;
    const visible = sx > marginX && sx < size.w - marginX && sy > marginY && sy < size.h - marginY;
    if (!visible) {
      engine.camera = {
        fromTx: view.tx,
        fromTy: view.ty,
        toTx: size.w / 2 - px[index] * view.k,
        toTy: size.h / 2 - py[index] * view.k,
        start: performance.now(),
        dur: CAMERA_MS,
      };
    }
  }
  requestDraw(engine);
}

export function handlePositions(engine: Engine, message: PositionsMessage): void {
  engine.px = message.x;
  engine.py = message.y;
  engine.alpha = message.alpha;

  // 拖拽中的节点以指针为准。Worker 的坐标至少滞后一批迭代，直接用它会让
  // 节点在"指针位置"与"上一帧位置"之间来回跳——这就是抖动。
  const drag = engine.drag;
  if (drag && drag.mode === "node") {
    engine.px[drag.index] = drag.wx;
    engine.py[drag.index] = drag.wy;
  }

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
      engine.props.root,
      engine.props.nodes.map((node) => node.id),
      engine.px,
      engine.py,
    );
  }
}

export function dispose(engine: Engine): void {
  engine.worker?.postMessage({ type: "stop" } satisfies GraphMessage);
  engine.worker?.terminate();
  engine.worker = null;
  if (engine.frame) cancelAnimationFrame(engine.frame);
  engine.frame = 0;
}

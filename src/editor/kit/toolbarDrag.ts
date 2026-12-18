import { createSignal, onCleanup, type Accessor } from "solid-js";
import { settings, updateSettings, type ToolbarDock } from "../../app/settings";
import { cellRect, dockAt, dockRect, type DockBox, type DockRect } from "./toolbarDock";
import { collapseGhost, LIFT, liftGhost, settleGhost, translate } from "./toolbarGhost";

/** 指针移动超过这个距离才算拖拽，避免点按钮变成拖工具栏 */
const THRESHOLD = 4;
/** 幽灵跟手的平滑系数：每帧向目标靠近的比例，越小拖尾越明显 */
const FOLLOW = 0.34;

let suppressUntil = 0;

/** 拖完紧接着的那次 click 要吞掉，否则松手会顺手点到按钮 */
export function toolbarClickSuppressed(): boolean {
  return Date.now() < suppressUntil;
}

export interface ToolbarPreview extends DockRect {
  dock: ToolbarDock;
}

export interface ToolbarDrag {
  dragging: Accessor<boolean>;
  landing: Accessor<boolean>;
  /** 每次吸附落位 +1：真工具栏据此播放「从一格展开」的动画 */
  expandTick: Accessor<number>;
  preview: Accessor<ToolbarPreview | null>;
  onPointerDown: (event: PointerEvent) => void;
}

interface Size {
  width: number;
  height: number;
}

/** 横排 / 竖排两种形态的真实尺寸（已乘缩放）：落点预览要按目标形态画，不能按当前形态 */
interface Sizes {
  horizontal: Size;
  vertical: Size;
  scale: number;
}

interface Session {
  source: HTMLElement;
  rect: DOMRect;
  box: DockBox;
  sizes: Sizes;
  grabX: number;
  grabY: number;
  originX: number;
  originY: number;
  active: boolean;
}

/** 一次拖拽里会变的全部量：幽灵位置、平滑跟手的当前 / 目标点 */
interface Motion {
  ghost: HTMLElement | null;
  w: number;
  h: number;
  curX: number;
  curY: number;
  targetX: number;
  targetY: number;
  raf: number;
}

interface Output {
  dragging: (value: boolean) => void;
  landing: (value: boolean) => void;
  preview: (value: ToolbarPreview | null) => void;
  expand: () => void;
}

/** 每帧向目标点靠近一点：比直接跟手多一层轻微拖尾，看起来更顺 */
function tick(m: Motion): void {
  m.curX += (m.targetX - m.curX) * FOLLOW;
  m.curY += (m.targetY - m.curY) * FOLLOW;
  if (m.ghost) m.ghost.style.transform = translate(m.curX, m.curY, m.w, m.h, LIFT);
  m.raf = requestAnimationFrame(() => tick(m));
}

/** 可落位的编辑区：博客的属性条（frontmatter）不算在内，预览不能压在上面 */
function editorBox(source: HTMLElement, container: HTMLElement): DockBox {
  const box = container.getBoundingClientRect();
  const prev = source.previousElementSibling;
  const inset =
    prev instanceof HTMLElement && prev.classList.contains("propsbar")
      ? prev.getBoundingClientRect().height
      : 0;
  return {
    left: box.left,
    right: box.right,
    bottom: box.bottom,
    top: box.top + inset,
    width: box.width,
    height: Math.max(1, box.height - inset),
  };
}

/** 量一次两种形态的尺寸：挂一个离屏探针，先横排量、再加竖排类量。
 *  横排按编辑区宽度封顶（窄栏会折行，高度跟着变），竖排按编辑区高度封顶。 */
function measure(source: HTMLElement, rect: DOMRect, box: DockBox): Sizes {
  const scale = rect.width / Math.max(1, source.offsetWidth) || 1;
  const probe = source.cloneNode(true) as HTMLElement;
  probe.classList.remove(
    "is-dock-left",
    "is-dock-right",
    "is-dock-bottom",
    "is-drag-source",
    "is-landing",
  );
  probe.classList.add("toolbar-measure");
  probe.style.setProperty("--tb-scale", "1");
  for (const grip of probe.querySelectorAll(".toolbar__grip")) grip.classList.remove("is-on");
  document.body.append(probe);
  probe.style.maxWidth = `${Math.max(80, (box.width - 28) / scale)}px`;
  const horizontal = { width: probe.offsetWidth * scale, height: probe.offsetHeight * scale };
  probe.style.maxWidth = "none";
  probe.style.maxHeight = `${Math.max(80, (box.height - 20) / scale)}px`;
  probe.classList.add("is-dock-left");
  const vertical = { width: probe.offsetWidth * scale, height: probe.offsetHeight * scale };
  probe.remove();
  return { horizontal, vertical, scale };
}

/** 指针当前该吸附到哪条边，以及对应的落点矩形（按目标形态的尺寸，竖排封顶编辑区高度） */
function previewAt(session: Session, clientX: number, clientY: number): ToolbarPreview {
  const { box, sizes } = session;
  const px = Math.min(Math.max(clientX, box.left), box.right);
  const py = Math.min(Math.max(clientY, box.top), box.bottom);
  const dock = dockAt(px, py, box);
  const vertical = dock === "left" || dock === "right";
  const width = vertical ? sizes.vertical.width : sizes.horizontal.width;
  const height = vertical ? sizes.vertical.height : sizes.horizontal.height;
  return { dock, ...dockRect(dock, box, width, height) };
}

function begin(m: Motion, out: Output, session: Session): void {
  session.active = true;
  const { source, rect, grabX, grabY, originX, originY } = session;
  m.ghost = liftGhost(source, rect);
  m.w = rect.width;
  m.h = rect.height;
  m.curX = m.targetX = originX - grabX;
  m.curY = m.targetY = originY - grabY;
  m.ghost.style.transform = translate(m.curX, m.curY, m.w, m.h, LIFT);
  requestAnimationFrame(() => m.ghost?.classList.add("is-lifted"));
  m.raf = requestAnimationFrame(() => tick(m));
  out.dragging(true);
  document.body.classList.add("is-toolbar-dragging");
}

function end(
  m: Motion,
  out: Output,
  session: Session,
  commit: boolean,
  current: () => ToolbarPreview | null,
): void {
  cancelAnimationFrame(m.raf);
  document.body.classList.remove("is-toolbar-dragging");
  const node = m.ghost;
  m.ghost = null;
  if (!session.active) return;
  suppressUntil = Date.now() + 250;
  const landed = current();
  const dock = landed?.dock ?? settings().editor.toolbarDock;
  const changed = commit && landed !== null && dock !== settings().editor.toolbarDock;
  const home: DockRect = {
    x: session.rect.left,
    y: session.rect.top,
    width: session.rect.width,
    height: session.rect.height,
  };
  const target = commit && landed ? landed : home;
  out.landing(true);
  const done = (): void => {
    if (commit && dock !== settings().editor.toolbarDock) {
      updateSettings({ editor: { toolbarDock: dock } });
      out.expand();
    }
    out.preview(null);
    out.dragging(false);
    out.landing(false);
  };
  if (!node) {
    done();
    return;
  }
  if (changed && landed) {
    collapseGhost(node, cellRect(landed, dock, session.sizes.scale), () => {
      node.remove();
      done();
    });
    return;
  }
  settleGhost(node, { w: m.w, h: m.h }, target, done);
}

/** 按下左键开始跟踪：移动超过阈值才真正拿起来，松手或 Esc 结束 */
function startDrag(
  root: Accessor<HTMLElement | undefined>,
  event: PointerEvent,
  m: Motion,
  out: Output,
  current: () => ToolbarPreview | null,
): void {
  if (event.button !== 0) return;
  const source = root();
  const container = source?.parentElement;
  if (!source || !container) return;
  const rect = source.getBoundingClientRect();
  const box = editorBox(source, container);
  const session: Session = {
    source,
    rect,
    box,
    sizes: measure(source, rect, box),
    grabX: event.clientX - rect.left,
    grabY: event.clientY - rect.top,
    originX: event.clientX,
    originY: event.clientY,
    active: false,
  };
  try {
    source.setPointerCapture(event.pointerId);
  } catch {
    // 少数环境不支持捕获，window 监听兜底
  }
  const move = (e: PointerEvent): void => {
    if (!session.active) {
      if (Math.hypot(e.clientX - session.originX, e.clientY - session.originY) < THRESHOLD) return;
      begin(m, out, session);
    }
    m.targetX = e.clientX - session.grabX;
    m.targetY = e.clientY - session.grabY;
    out.preview(previewAt(session, e.clientX, e.clientY));
  };
  const finish = (commit: boolean): void => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", onKey, true);
    try {
      source.releasePointerCapture(event.pointerId);
    } catch {
      // 已经释放过就算了
    }
    end(m, out, session, commit, current);
  };
  const up = (): void => finish(true);
  const cancel = (): void => finish(false);
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") finish(false);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", onKey, true);
}

export function createToolbarDrag(root: Accessor<HTMLElement | undefined>): ToolbarDrag {
  const [dragging, setDragging] = createSignal(false);
  const [landing, setLanding] = createSignal(false);
  const [preview, setPreview] = createSignal<ToolbarPreview | null>(null);
  const [expandTick, setExpandTick] = createSignal(0);
  const motion: Motion = {
    ghost: null,
    w: 0,
    h: 0,
    curX: 0,
    curY: 0,
    targetX: 0,
    targetY: 0,
    raf: 0,
  };
  const out: Output = {
    dragging: setDragging,
    landing: setLanding,
    preview: setPreview,
    expand: () => setExpandTick((value) => value + 1),
  };
  const onPointerDown = (event: PointerEvent): void => startDrag(root, event, motion, out, preview);
  onCleanup(() => {
    cancelAnimationFrame(motion.raf);
    motion.ghost?.remove();
    motion.ghost = null;
    document.body.classList.remove("is-toolbar-dragging");
  });
  return { dragging, landing, expandTick, preview, onPointerDown };
}

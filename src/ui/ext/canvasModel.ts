import { createEffect, createSignal, type Accessor } from "solid-js";
import {
  emptyScene,
  parseScene,
  sceneSvg,
  sceneToJson,
  type Scene,
  type SceneElement,
  type SceneTool,
} from "../../ext/scene";

interface Drag {
  index: number;
  mode: "move" | "draw";
  dx: number;
  dy: number;
}

interface Point {
  x: number;
  y: number;
}

export interface CanvasApi {
  scene: Accessor<Scene>;
  tool: Accessor<SceneTool>;
  color: Accessor<string>;
  selected: Accessor<number>;
  selectedEl: Accessor<SceneElement | undefined>;
  setTool: (tool: SceneTool) => void;
  pickColor: (value: string) => void;
  remove: () => void;
  clear: () => void;
  setLabel: (value: string) => void;
  attachBoard: (el: HTMLDivElement) => void;
  attachLabel: (el: HTMLInputElement) => void;
  onDown: (event: PointerEvent) => void;
  onMove: (event: PointerEvent) => void;
  onUp: (event: PointerEvent) => void;
}

function makeElement(tool: SceneTool, point: Point, color: string): SceneElement {
  if (tool === "arrow") {
    return { t: "arrow", x: point.x, y: point.y, x2: point.x, y2: point.y, color };
  }
  if (tool === "text") return { t: "text", x: point.x, y: point.y, text: "文本", color };
  const shape = tool === "ellipse" ? "ellipse" : "rect";
  return { t: shape, x: point.x, y: point.y, w: 0, h: 0, color };
}

/** 拖动 / 拉框时更新图元。移动箭头要带着终点一起平移，否则箭头会被拉长。 */
function reshape(el: SceneElement, point: Point, drag: Drag): SceneElement {
  if (drag.mode === "draw") {
    if (el.t === "arrow") return { ...el, x2: point.x, y2: point.y };
    if (el.t === "text") return el;
    return { ...el, w: Math.max(8, point.x - el.x), h: Math.max(8, point.y - el.y) };
  }
  const x = point.x - drag.dx;
  const y = point.y - drag.dy;
  if (el.t === "arrow") {
    const shiftX = x - el.x;
    const shiftY = y - el.y;
    return { ...el, x, y, x2: (el.x2 ?? el.x) + shiftX, y2: (el.y2 ?? el.y) + shiftY };
  }
  return { ...el, x, y };
}

/** 点一下就松手：补成默认尺寸，否则画布上什么都没有。 */
function finishDraw(el: SceneElement): SceneElement {
  if (el.t === "rect" || el.t === "ellipse") {
    return { ...el, w: Math.max(120, el.w ?? 0), h: Math.max(70, el.h ?? 0) };
  }
  if (el.t === "arrow" && el.x2 === el.x && el.y2 === el.y) {
    return { ...el, x2: el.x + 120, y2: el.y };
  }
  return el;
}

function pointOf(event: PointerEvent, board: HTMLDivElement | undefined, scene: Scene): Point {
  const svg = board?.querySelector("svg");
  const rect = (svg ?? board)?.getBoundingClientRect();
  if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
  return {
    x: ((event.clientX - rect.left) / rect.width) * scene.w,
    y: ((event.clientY - rect.top) / rect.height) * scene.h,
  };
}

function useSceneModel(value: string, onInput: (next: string) => void) {
  const [scene, setScene] = createSignal<Scene>(parseScene(value) ?? emptyScene());
  const commit = (next: Scene): void => {
    setScene(next);
    onInput(sceneToJson(next));
  };
  const patch = (index: number, next: (el: SceneElement) => SceneElement): void => {
    commit({
      ...scene(),
      elements: scene().elements.map((el, i) => (i === index ? next(el) : el)),
    });
  };
  return { scene, commit, patch };
}

interface PointerCtx {
  board: () => HTMLDivElement | undefined;
  scene: Accessor<Scene>;
  commit: (next: Scene) => void;
  tool: Accessor<SceneTool>;
  color: Accessor<string>;
  setSelected: (index: number) => void;
  focusLabel: () => void;
}

function usePointer(ctx: PointerCtx) {
  let drag: Drag | null = null;

  const onDown = (event: PointerEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const point = pointOf(event, ctx.board(), ctx.scene());
    ctx.board()?.setPointerCapture(event.pointerId);

    if (ctx.tool() === "select") {
      const hit = target.closest<HTMLElement>("[data-el]");
      const index = hit?.dataset.el === undefined ? -1 : Number(hit.dataset.el);
      ctx.setSelected(Number.isNaN(index) ? -1 : index);
      const el = ctx.scene().elements[index];
      if (el) drag = { index, mode: "move", dx: point.x - el.x, dy: point.y - el.y };
      return;
    }

    const next = [...ctx.scene().elements, makeElement(ctx.tool(), point, ctx.color())];
    ctx.commit({ ...ctx.scene(), elements: next });
    drag = { index: next.length - 1, mode: "draw", dx: 0, dy: 0 };
    ctx.setSelected(drag.index);
    if (ctx.tool() === "text") queueMicrotask(ctx.focusLabel);
  };

  const onMove = (event: PointerEvent): void => {
    const current = drag;
    if (!current) return;
    const point = pointOf(event, ctx.board(), ctx.scene());
    const next = ctx
      .scene()
      .elements.map((el, i) => (i === current.index ? reshape(el, point, current) : el));
    ctx.commit({ ...ctx.scene(), elements: next });
  };

  const onUp = (event: PointerEvent): void => {
    const current = drag;
    drag = null;
    const board = ctx.board();
    if (board?.hasPointerCapture(event.pointerId)) board.releasePointerCapture(event.pointerId);
    if (!current || current.mode !== "draw") return;
    const next = ctx.scene().elements.map((el, i) => (i === current.index ? finishDraw(el) : el));
    ctx.commit({ ...ctx.scene(), elements: next });
  };

  return { onDown, onMove, onUp };
}

interface ActionCtx {
  model: ReturnType<typeof useSceneModel>;
  setColor: (value: string) => void;
  selected: Accessor<number>;
  setSelected: (index: number) => void;
}

/** 颜色、删除、清空、改文字：都只做一件事——改模型。 */
function useActions(ctx: ActionCtx) {
  const pickColor = (value: string): void => {
    ctx.setColor(value);
    if (ctx.selected() >= 0) ctx.model.patch(ctx.selected(), (el) => ({ ...el, color: value }));
  };

  const remove = (): void => {
    if (ctx.selected() < 0) return;
    ctx.model.commit({
      ...ctx.model.scene(),
      elements: ctx.model.scene().elements.filter((_, i) => i !== ctx.selected()),
    });
    ctx.setSelected(-1);
  };

  const clear = (): void => {
    ctx.model.commit(emptyScene());
    ctx.setSelected(-1);
  };

  const setLabel = (value: string): void => {
    if (ctx.selected() >= 0) ctx.model.patch(ctx.selected(), (el) => ({ ...el, text: value }));
  };

  return { pickColor, remove, clear, setLabel };
}

/** 白板的状态与动作。布局留给组件，这里只保证"改模型就写回 JSON"。 */
export function useCanvas(props: { value: string; onInput: (next: string) => void }): CanvasApi {
  const model = useSceneModel(props.value, props.onInput);
  const [tool, setTool] = createSignal<SceneTool>("select");
  const [color, setColor] = createSignal("accent");
  const [selected, setSelected] = createSignal(-1);
  let board: HTMLDivElement | undefined;
  let label: HTMLInputElement | undefined;

  createEffect(() => {
    const svg = sceneSvg(model.scene(), { interactive: true, selected: selected() });
    if (board) board.innerHTML = svg;
  });

  const pointer = usePointer({
    board: () => board,
    scene: model.scene,
    commit: model.commit,
    tool,
    color,
    setSelected,
    focusLabel: () => label?.focus(),
  });

  const actions = useActions({ model, setColor, selected, setSelected });

  return {
    scene: model.scene,
    tool,
    color,
    selected,
    selectedEl: () => model.scene().elements[selected()],
    setTool,
    ...actions,
    attachBoard: (el) => {
      board = el;
    },
    attachLabel: (el) => {
      label = el;
    },
    ...pointer,
  };
}

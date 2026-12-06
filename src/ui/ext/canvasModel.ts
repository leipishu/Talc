import { createEffect, createSignal, onCleanup } from "solid-js";
import {
  emptyScene,
  parseScene,
  sceneToJson,
  type Rect,
  type Scene,
  type SceneTool,
} from "../../ext/scene";
import { sceneSvg } from "../../ext/sceneSvg";
import {
  clearScene,
  duplicateSelected,
  pickColor,
  removeSelected,
  reorderSelected,
  setLabel,
} from "./canvasActions";
import { SceneHistory } from "./canvasHistory";
import { PointerEngine } from "./canvasPointer";
import type { ActionCtx, CanvasApi, CanvasModel } from "./canvasTypes";

/** 画布状态与历史。拖动过程只 `apply`，离散操作才 `commit`，
 *  一次拖动在撤销栈里只占一步。 */
function useSceneModel(value: string, onInput: (next: string) => void): CanvasModel {
  const [scene, setScene] = createSignal<Scene>(parseScene(value) ?? emptyScene());
  const history = new SceneHistory();
  const [tick, setTick] = createSignal(0);

  // 拖动过程中只改内存里的场景；JSON 序列化与父级更新留到松手
  const apply = (next: Scene): void => {
    setScene(next);
  };
  const flush = (): void => onInput(sceneToJson(scene()));

  const commit = (next: Scene): void => {
    history.push(scene());
    setScene(next);
    onInput(sceneToJson(next));
    setTick((n) => n + 1);
  };

  const finish = (origin: Scene): void => {
    if (JSON.stringify(origin) === JSON.stringify(scene())) history.drop();
    setTick((n) => n + 1);
    flush();
  };

  const undo = (): void => {
    const previous = history.undo(scene());
    if (!previous) return;
    apply(previous);
    setTick((n) => n + 1);
  };

  const redo = (): void => {
    const next = history.redo(scene());
    if (!next) return;
    apply(next);
    setTick((n) => n + 1);
  };

  return {
    scene,
    history,
    apply,
    commit,
    flush,
    finish,
    undo,
    redo,
    canUndo: () => {
      tick();
      return history.canUndo;
    },
    canRedo: () => {
      tick();
      return history.canRedo;
    },
  };
}

/** 每帧最多重画一次：拖动时一次手势可能触发几十次场景更新。 */
function useCanvasRender(
  model: CanvasModel,
  selected: () => number[],
  board: () => HTMLDivElement | undefined,
): void {
  let frame = 0;
  createEffect(() => {
    model.scene();
    selected();
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const el = board();
      if (el) el.innerHTML = sceneSvg(model.scene(), { interactive: true, selected: selected() });
    });
  });
  onCleanup(() => {
    if (frame) cancelAnimationFrame(frame);
  });
}

/** 白板的状态、历史与指针交互。布局留给组件，这里只保证"改模型就写回 JSON"。 */
export function useCanvas(props: { value: string; onInput: (next: string) => void }): CanvasApi {
  const model = useSceneModel(props.value, props.onInput);
  const [tool, setTool] = createSignal<SceneTool>("select");
  const [color, setColor] = createSignal("accent");
  const [snap, setSnap] = createSignal(true);
  const [selected, setSelected] = createSignal<number[]>([]);
  const [marquee, setMarquee] = createSignal<Rect | null>(null);
  let board: HTMLDivElement | undefined;
  let label: HTMLInputElement | undefined;

  useCanvasRender(model, selected, () => board);

  const ctx: ActionCtx = { model, selected, setSelected, color, setColor, snap, setSnap };
  const engine = new PointerEngine({
    ...ctx,
    board: () => board,
    tool,
    setMarquee,
    focusLabel: () => label?.focus(),
  });

  return {
    scene: model.scene,
    tool,
    color,
    snap,
    selected,
    selectedEl: () => {
      const ids = selected();
      return ids.length === 1 ? model.scene().elements[ids[0] ?? -1] : undefined;
    },
    marquee,
    canUndo: model.canUndo,
    canRedo: model.canRedo,
    setTool,
    toggleSnap: () => setSnap(!snap()),
    undo: model.undo,
    redo: model.redo,
    pickColor: (value) => pickColor(ctx, value),
    remove: () => removeSelected(ctx),
    duplicate: () => duplicateSelected(ctx),
    bringFront: () => reorderSelected(ctx, true),
    sendBack: () => reorderSelected(ctx, false),
    clear: () => clearScene(ctx),
    setLabel: (value) => setLabel(ctx, value),
    attachBoard: (el) => {
      board = el;
    },
    attachLabel: (el) => {
      label = el;
    },
    onDown: (event) => engine.down(event),
    onMove: (event) => engine.move(event),
    onUp: (event) => engine.up(event),
    onKeyDown: (event) => engine.key(event),
  };
}

/** 选区的百分比位置：画布随窗口缩放，覆盖层跟着一起缩。 */
export function marqueeStyle(rect: Rect, scene: Scene): Record<string, string> {
  return {
    left: `${(rect.x / scene.w) * 100}%`,
    top: `${(rect.y / scene.h) * 100}%`,
    width: `${(rect.w / scene.w) * 100}%`,
    height: `${(rect.h / scene.h) * 100}%`,
  };
}

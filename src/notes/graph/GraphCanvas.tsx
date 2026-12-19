import { createEffect, on, onCleanup, onMount } from "solid-js";
import type { GraphEdge, GraphNode } from "../../ipc/notes";
import type { PositionsMessage } from "./graph.worker";
import { createEngine, dispose, handlePositions, highlightNode, resize, startSim } from "./canvas";
import type { Engine } from "./canvas";
import { contextMenu, doubleClick, pointerDown, pointerMove, pointerUp, wheel } from "./input";

/** 图谱画布：只负责把事件转给 `canvas.ts` 与 `input.ts` 里的函数。
 *
 *  引擎的每个动作都是独立函数（不塞进一个大闭包），既是为了单文件行数，
 *  也是为了"改绘制不动交互"——绘制在 `draw.ts`，状态与相机在 `canvas.ts`。 */
/** 事件表。抽出来只为一件事：组件体里少七行 `guard(...)`，
 *  读的时候能一眼看到"挂载、两个 effect、一个 canvas"。 */
function handlers(get: () => Engine | null) {
  const wrap = (run: (state: Engine, event: Event) => void) => (event: Event) => {
    const state = get();
    if (state) run(state, event);
  };
  return {
    onPointerDown: wrap((state, event) => pointerDown(state, event as PointerEvent)),
    onPointerMove: wrap((state, event) => pointerMove(state, event as PointerEvent)),
    onPointerUp: wrap((state, event) => pointerUp(state, event as PointerEvent)),
    onPointerCancel: wrap((state, event) => pointerUp(state, event as PointerEvent)),
    onWheel: wrap((state, event) => wheel(state, event as WheelEvent)),
    onDblClick: wrap((state, event) => doubleClick(state, event as MouseEvent)),
    onContextMenu: wrap((state, event) => contextMenu(state, event as MouseEvent)),
  };
}

export function GraphCanvas(props: {
  root: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  centerId: string | null;
  activeId: string | null;
  onOpen: (id: string) => void;
  onLocal: (id: string) => void;
  onMenu: (id: string, x: number, y: number) => void;
}) {
  let canvas!: HTMLCanvasElement;
  let engine: Engine | null = null;

  onMount(() => {
    engine = createEngine(canvas, props);
    engine.worker?.addEventListener("message", (event: MessageEvent<PositionsMessage>) => {
      if (engine) handlePositions(engine, event.data);
    });
    const observer = new ResizeObserver(() => {
      if (engine) resize(engine);
    });
    observer.observe(canvas);
    resize(engine);
    startSim(engine);

    onCleanup(() => {
      observer.disconnect();
      if (engine) dispose(engine);
      engine = null;
    });
  });

  // 换过滤、换中心之后节点表是新的：旧坐标对新节点没有意义
  createEffect(
    on(
      () => [props.nodes, props.edges] as const,
      () => {
        if (engine) startSim(engine);
      },
    ),
  );

  // 侧栏点开任何一篇（文件树、标签、书签、搜索结果）都会换掉 activeId：
  // 在图里指出它在哪，必要时把视角挪过去
  createEffect(
    on(
      () => props.activeId,
      (id) => {
        if (!engine) return;
        const index = id ? props.nodes.findIndex((node) => node.id === id) : -1;
        highlightNode(engine, index, true);
      },
    ),
  );

  return <canvas class="ngraph__canvas" ref={canvas} {...handlers(() => engine)} />;
}

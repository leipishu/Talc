import { createEffect, on, onCleanup, onMount } from "solid-js";
import type { GraphEdge, GraphNode } from "../../ipc/notes";
import type { PositionsMessage } from "./graph.worker";
import {
  createEngine,
  dispose,
  doubleClick,
  handlePositions,
  pointerDown,
  pointerMove,
  pointerUp,
  resize,
  startSim,
  wheel,
} from "./canvas";
import type { Engine } from "./canvas";

/** 图谱画布：只负责把事件转给 `canvas.ts` 里的引擎。
 *
 *  引擎的每个动作都是独立函数（不塞进一个大闭包），既是为了单文件行数，
 *  也是为了"改绘制不动交互"——绘制在 `draw.ts`，状态与事件在这里。 */
export function GraphCanvas(props: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  centerId: string | null;
  onOpen: (id: string) => void;
  onLocal: (id: string) => void;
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

  const guard = (run: (state: Engine, event: Event) => void) => (event: Event) => {
    if (engine) run(engine, event);
  };

  return (
    <canvas
      class="ngraph__canvas"
      ref={canvas}
      onPointerDown={guard((state, event) => pointerDown(state, event as PointerEvent))}
      onPointerMove={guard((state, event) => pointerMove(state, event as PointerEvent))}
      onPointerUp={guard((state, event) => pointerUp(state, event as PointerEvent))}
      onPointerCancel={guard((state, event) => pointerUp(state, event as PointerEvent))}
      onWheel={guard((state, event) => wheel(state, event as WheelEvent))}
      onDblClick={guard((state, event) => doubleClick(state, event as MouseEvent))}
    />
  );
}

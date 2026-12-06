import type { Accessor } from "solid-js";
import type { Rect, Scene, SceneElement, SceneTool } from "../../ext/scene";
import type { Handle, Point } from "./canvasGeometry";
import type { SceneHistory } from "./canvasHistory";

export interface CanvasModel {
  scene: Accessor<Scene>;
  history: SceneHistory;
  /** 只改画布、不记历史：拖动过程中的每一帧。 */
  apply: (next: Scene) => void;
  /** 改画布并记一步历史：离散操作。 */
  commit: (next: Scene) => void;
  /** 把手势期间的改动写回文档（拖动结束才调用）。 */
  flush: () => void;
  /** 手势结束：没有实际变化就把历史撤掉。 */
  finish: (origin: Scene) => void;
  undo: () => void;
  redo: () => void;
  canUndo: Accessor<boolean>;
  canRedo: Accessor<boolean>;
}

export interface ActionCtx {
  model: CanvasModel;
  selected: Accessor<number[]>;
  setSelected: (next: number[]) => void;
  color: Accessor<string>;
  setColor: (value: string) => void;
  snap: Accessor<boolean>;
  setSnap: (value: boolean) => void;
}

export interface CanvasCtx extends ActionCtx {
  board: () => HTMLDivElement | undefined;
  tool: Accessor<SceneTool>;
  setMarquee: (rect: Rect | null) => void;
  focusLabel: () => void;
}

export interface Drag {
  mode: "move" | "resize" | "draw" | "marquee";
  start: Point;
  origin: Scene;
  index: number;
  handle?: Handle;
  /** 框选时按住 Shift 的初始选择 */
  base?: number[];
}

export interface CanvasApi {
  scene: Accessor<Scene>;
  tool: Accessor<SceneTool>;
  color: Accessor<string>;
  snap: Accessor<boolean>;
  selected: Accessor<number[]>;
  selectedEl: Accessor<SceneElement | undefined>;
  marquee: Accessor<Rect | null>;
  canUndo: Accessor<boolean>;
  canRedo: Accessor<boolean>;
  setTool: (tool: SceneTool) => void;
  pickColor: (value: string) => void;
  toggleSnap: () => void;
  undo: () => void;
  redo: () => void;
  remove: () => void;
  duplicate: () => void;
  bringFront: () => void;
  sendBack: () => void;
  clear: () => void;
  setLabel: (value: string) => void;
  attachBoard: (el: HTMLDivElement) => void;
  attachLabel: (el: HTMLInputElement) => void;
  onDown: (event: PointerEvent) => void;
  onMove: (event: PointerEvent) => void;
  onUp: (event: PointerEvent) => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

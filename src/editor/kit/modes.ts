import { Compartment } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { EditorView, lineNumbers } from "@codemirror/view";
import type { FeatureMode } from "../../app/features";
import type { ViewMode } from "../../app/modes/types";
import { settings } from "../../app/settings";
import { liveTheme, sourceTheme } from "../cmTheme";
import { livePreview } from "../livePreview";
import { sourceTokens } from "../sourceTokens";

/** 三个可重配插槽：主题、装饰、行号。 */
export interface Comps {
  font: Compartment;
  deco: Compartment;
  gutter: Compartment;
}

/** compartment 是全应用共享的"插槽"：同一份文档的状态会在两栏之间搬来搬去，
 *  必须用同一组 key。否则恢复出来的状态里，旧实例配置的扩展还生效——
 *  表现就是"切到直观模式了，还是源码样式的文本"。 */
export const COMPS: Comps = {
  font: new Compartment(),
  deco: new Compartment(),
  gutter: new Compartment(),
};

/** 源码模式：按节点分色的语法着色 + 行号；另外两种只差"标记是否隐藏"。 */
export function decorationsFor(mode: ViewMode, modeId: FeatureMode): Extension {
  return mode === "source" ? sourceTokens : livePreview(mode, modeId);
}

export function themeFor(mode: ViewMode): Extension {
  return mode === "source" ? sourceTheme : liveTheme;
}

/** 源码模式给行号，另外两种保持无干扰。 */
export function guttersFor(mode: ViewMode): Extension {
  return mode === "source" && settings().editor.lineNumbers ? lineNumbers() : [];
}

/** 切视图模式只重配插槽，不重建文档，撤销栈不受影响。 */
export function applyMode(
  view: EditorView,
  mode: ViewMode,
  comps: Comps,
  modeId: FeatureMode,
): void {
  view.dispatch({
    effects: [
      comps.font.reconfigure(themeFor(mode)),
      comps.deco.reconfigure(decorationsFor(mode, modeId)),
      comps.gutter.reconfigure(guttersFor(mode)),
    ],
  });
}

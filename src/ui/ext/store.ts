import { createSignal } from "solid-js";
import type { ExtKind } from "../../ext/blockSource";
import type { PaneMode } from "./paneMode";

/** 打开中的可视化编辑器。`apply` 由发起方捕获（编辑器视图 + 区间），
 *  弹窗自己不认识 CodeMirror，也不需要知道块在文档里的位置。 */
export interface ExtEdit {
  kind: ExtKind;
  source: string;
  apply: (next: string) => void;
  /** 从块上的「源码」按钮进来时直接落在源码模式 */
  initialMode?: PaneMode;
}

const [extEdit, setExtEdit] = createSignal<ExtEdit | null>(null);

export { extEdit };

export function openExtEditor(next: ExtEdit): void {
  setExtEdit(next);
}

export function closeExtEditor(): void {
  setExtEdit(null);
}

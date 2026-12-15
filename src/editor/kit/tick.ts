import { createSignal } from "solid-js";
import { EditorView } from "@codemirror/view";

/** 编辑器每次选区或文档变化都 +1。
 *
 *  格式栏的"选中态"是纯计算（`activeFormats`），需要一个信号告诉 Solid 重算。
 *  按编辑器实例分别订阅要多一套生命周期；这里用一次全局计数换简单——
 *  多个窗格同时开着时，别栏的输入会让这一栏也重算一次，代价是几次几十字节的
 *  字符串切片。 */
const [editTick, setEditTick] = createSignal(0);

export { editTick };

/** 整份状态被换掉时手动敲一下。
 *
 *  `view.setState()` 不走事务，`updateListener` 收不到回调——切标签之后
 *  撤销栈已经换成另一篇的了，格式栏的撤销 / 重做按钮却还按旧状态亮着。 */
export function bumpEditTick(): void {
  setEditTick((n) => n + 1);
}

export const tickOnEdit = EditorView.updateListener.of((update) => {
  if (update.selectionSet || update.docChanged) setEditTick((n) => n + 1);
});

/** 表格单元格的选区属于浏览器：拖选、Shift+方向键都不经过 CodeMirror 事务，
 *  格式栏的选中态要靠 `selectionchange` 才知道该重算。只在焦点落在表格里时敲。 */
if (typeof document !== "undefined") {
  document.addEventListener("selectionchange", () => {
    const active = document.activeElement;
    if (active instanceof Element && active.closest(".cm-table")) setEditTick((n) => n + 1);
  });
}

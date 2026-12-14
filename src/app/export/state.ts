import { createSignal } from "solid-js";
import type { ExportTarget } from "./target";
import { focusedTarget, openTargetOf } from "./target";

/** 导出弹窗的开关与目标。目标在打开那一刻定下来：
 *  弹窗开着的时候用户不该切标签，切换标签也不会偷偷换掉要导出的那篇。 */
const [target, setTarget] = createSignal<ExportTarget | null>(null);

export { target };

export function openExport(next: ExportTarget | null): void {
  if (next) setTarget(next);
}

export function closeExport(): void {
  setTarget(null);
}

/** 顶栏按钮 / 快捷键：焦点栏当前那一篇。没有文件时什么都不做。 */
export function openExportForActive(): void {
  openExport(focusedTarget());
}

/** 侧栏菜单：这个文件必须已经打开，否则没有"当前缓冲"可用。 */
export function openExportForPath(path: string): void {
  openExport(openTargetOf(path));
}

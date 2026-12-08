import { createSignal } from "solid-js";
import { dissolveTab, liftTab, moveLifted } from "../../ui/shell/tabLift";
import {
  clearRowDrop,
  dropRowsInto,
  resolveRowTarget,
  setDragLabel,
  suppressClicks,
  trackPointer,
  updateRowDrop,
} from "../tabs/drag";

/** 指针下的目录行：拖到目录上就是"移到这个目录"。 */
export const [dropDir, setDropDir] = createSignal<string | null>(null);

function dirUnder(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  return el?.closest<HTMLElement>('.nrow[data-kind="dir"]')?.dataset.path ?? null;
}

/** 从文件树拖文件：走指针事件，不用 HTML5 拖放。
 *
 *  桌面壳把窗口级拖放交给系统处理，页面内的 dragstart / drop 会被判成"不可投放"，
 *  整个编辑区只剩禁止符号；自己跟踪指针就没有这层干扰——标签拖拽当初也是为这个
 *  改的。落点仍然走 `updateRowDrop` / `dropRowsInto`，与 HTML5 时代同一套五分区。 */
export function startRowDrag(
  event: PointerEvent,
  paths: string[],
  label: string,
  onMove: (paths: string[], toDir: string) => void,
): void {
  if (event.button !== 0 || paths.length === 0) return;
  const target = event.target as Element | null;
  // 改名输入框里的拖动是选字，不是拖文件
  if (target?.closest(".nrow__rename")) return;

  const source = target?.closest<HTMLElement>(".nrow");
  if (!source) return;
  // 目录只能拖到另一个目录上（树内移动）；拖进编辑区没有意义
  const isDir = source.dataset.kind === "dir";
  try {
    source.setPointerCapture(event.pointerId);
  } catch {
    // 少数环境下不支持，退回普通的 window 监听
  }

  trackPointer({
    source,
    event,
    onBegin: (rect) => {
      liftTab(source, rect);
      setDragLabel(label);
      document.body.classList.add("is-tab-dragging");
    },
    onMove: (event, grabX, grabY) => {
      moveLifted(event.clientX - grabX, event.clientY - grabY);
      updateRowDrop(event.clientX, event.clientY);
      setDropDir(dirUnder(event.clientX, event.clientY));
    },
    onFinish: (commit, event) => {
      const x = event?.clientX ?? 0;
      const y = event?.clientY ?? 0;
      const dir = commit ? dirUnder(x, y) : null;
      const target = commit ? resolveRowTarget(x, y) : null;
      suppressClicks();
      clearRowDrop();
      setDropDir(null);
      document.body.classList.remove("is-tab-dragging");
      if (!commit) return dissolveTab();
      if (dir) {
        onMove(paths, dir);
        dissolveTab();
        return;
      }
      if (isDir || !target || target.kind === "blocked") return dissolveTab();
      void dropRowsInto(paths, x, y);
      dissolveTab();
    },
  });
}

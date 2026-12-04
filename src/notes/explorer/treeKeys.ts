import { createSignal } from "solid-js";
import type { Row } from "./rows";

/** 文件树的键盘导航：↑↓ 移动，←→ 折叠展开，Enter 打开。
 *  光标是这一层自己的，不写进 store——它不属于会话状态。 */
export function useTreeKeys(
  rows: () => Row[],
  pick: (index: number) => void,
  toggle: (path: string) => void,
  ensure: (index: number) => void,
  isOpen: (path: string) => boolean,
) {
  const [cursor, setCursor] = createSignal(0);

  const moveTo = (index: number): void => {
    const max = Math.max(0, rows().length - 1);
    const next = Math.min(max, Math.max(0, index));
    setCursor(next);
    ensure(next);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const row = rows()[cursor()];
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveTo(cursor() + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveTo(cursor() - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(cursor());
    } else if (event.key === "ArrowRight" && row?.node.kind === "dir") {
      event.preventDefault();
      if (!isOpen(row.node.path)) toggle(row.node.path);
    } else if (event.key === "ArrowLeft" && row?.node.kind === "dir") {
      event.preventDefault();
      if (isOpen(row.node.path)) toggle(row.node.path);
    }
  };

  return { cursor, moveTo, onKeyDown };
}

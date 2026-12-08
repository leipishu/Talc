import { createSignal } from "solid-js";

/** 列表的键盘导航：↑↓ 移动，←→ 折叠展开，Enter 打开。
 *  光标是这一层自己的，不写进 store——它不属于会话状态。
 *
 *  笔记文件树与博客文章库共用这一份：两边都是"一列固定行高的行"，
 *  差别只在行怎么取（一个来自 `VaultNode`，一个来自文章分组），
 *  所以这里只问路径、类型、开合，不认具体的数据结构。 */
export interface TreeKeyArgs {
  count: () => number;
  pathAt: (index: number) => string;
  kindAt: (index: number) => "file" | "dir";
  pick: (index: number) => void;
  toggle: (path: string) => void;
  ensure: (index: number) => void;
  isOpen: (path: string) => boolean;
}

export function useTreeKeys(args: TreeKeyArgs) {
  const [cursor, setCursor] = createSignal(0);

  const moveTo = (index: number): void => {
    const max = Math.max(0, args.count() - 1);
    const next = Math.min(max, Math.max(0, index));
    setCursor(next);
    args.ensure(next);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const at = Math.min(cursor(), Math.max(0, args.count() - 1));
    const kind = args.count() > 0 ? args.kindAt(at) : "file";
    const path = args.count() > 0 ? args.pathAt(at) : "";
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveTo(at + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveTo(at - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      args.pick(at);
    } else if (event.key === "ArrowRight" && kind === "dir") {
      event.preventDefault();
      if (!args.isOpen(path)) args.toggle(path);
    } else if (event.key === "ArrowLeft" && kind === "dir") {
      event.preventDefault();
      if (args.isOpen(path)) args.toggle(path);
    }
  };

  return { cursor, moveTo, onKeyDown };
}

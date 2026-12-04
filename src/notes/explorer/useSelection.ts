import { createSignal } from "solid-js";
import type { Row } from "./rows";

/** 文件树的多选。
 *
 *  Ctrl/Cmd 单个加减，Shift 选一段（按当前可见行算，折叠起来的行本来就不该被选中）。
 *  选择状态放在这一层，不进 store——它不是会话内容，重启就该没了。 */
export function useSelection(rows: () => Row[]) {
  const [selected, setSelected] = createSignal<Set<string>>(new Set());
  const [anchor, setAnchor] = createSignal<string | null>(null);

  const selectRange = (from: string, to: string): void => {
    const list = rows();
    const first = list.findIndex((row) => row.node.path === from);
    const last = list.findIndex((row) => row.node.path === to);
    if (first < 0 || last < 0) return;
    const [start, end] = first <= last ? [first, last] : [last, first];
    setSelected(new Set(list.slice(start, end + 1).map((row) => row.node.path)));
  };

  /** 点一行：先更新选择，再交给调用方决定要不要打开/展开。 */
  const pick = (path: string, event: MouseEvent): void => {
    if (event.shiftKey && anchor()) {
      selectRange(anchor() as string, path);
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      const next = new Set(selected());
      if (next.has(path)) next.delete(path);
      else next.add(path);
      setSelected(next);
      setAnchor(path);
      return;
    }
    setSelected(new Set([path]));
    setAnchor(path);
  };

  /** 右键落在没被选中的行上时，把选择收成这一行。 */
  const collapseTo = (path: string): void => {
    if (selected().has(path)) return;
    setSelected(new Set([path]));
    setAnchor(path);
  };

  const paths = (): string[] => [...selected()];

  return { selected, pick, collapseTo, paths };
}

import { EditorView } from "@codemirror/view";
import { silentJump } from "../../editor/silent";
import { currentMode, patch, sessions, views } from "./state";
import type { ModeId } from "./types";

export function cachedView(id: ModeId): EditorView | null {
  return views.get(id) ?? null;
}

export function cacheView(id: ModeId, view: EditorView): void {
  views.set(id, view);
}

let view: EditorView | null = null;

export function registerView(next: EditorView | null): void {
  view = next;
}

/** 卸载时只清掉自己那一份：新视图先挂上、旧视图后清理的顺序很常见，
 *  无条件置空会把刚注册好的视图抹掉，之后所有 activeView() 调用都拿到 null。 */
export function unregisterView(candidate: EditorView | null): void {
  if (view === candidate) view = null;
}

export function focusEditor(): void {
  view?.focus();
}

/** 工具栏需要拿到当前视图来改文档。 */
export function activeView(): EditorView | null {
  return view;
}

/** 把光标移到第 line 行并滚到视野中间。搜索结果点击后用它。
 *  带上 silentJump：跳过去只看位置，不把这一行的 markdown 标记翻出来。 */
export function revealLine(line: number): void {
  const target = view;
  if (!target) return;
  const number = Math.min(Math.max(1, Math.round(line)), target.state.doc.lines);
  const pos = target.state.doc.line(number).from;
  target.dispatch({
    selection: { anchor: pos },
    effects: EditorView.scrollIntoView(pos, { y: "center" }),
    annotations: silentJump.of(true),
  });
  target.focus();
}

/** 用最小 splice 替换缓冲，属性面板改 front-matter 时不会跳光标。
 *  没有挂载视图时（面板在编辑器之外、切换模式的空档）直接改会话文本，
 *  否则这次写入会静默消失——用户看到的就是"属性面板写了但没生效"。 */
export function replaceDoc(next: string): void {
  const target = view;
  if (!target) {
    const id = currentMode();
    if (!id || sessions[id].text === next) return;
    patch(id, { text: next, dirty: next !== sessions[id].saved });
    return;
  }
  const current = target.state.doc.toString();
  if (current === next) return;

  const limit = Math.min(current.length, next.length);
  let head = 0;
  while (head < limit && current[head] === next[head]) head++;

  let tail = 0;
  while (
    tail < limit - head &&
    current[current.length - 1 - tail] === next[next.length - 1 - tail]
  ) {
    tail++;
  }

  target.dispatch({
    changes: {
      from: head,
      to: current.length - tail,
      insert: next.slice(head, next.length - tail),
    },
    // 属性面板的写入也走"输入"语义：既进撤销栈，也能和相邻输入合成一步
    userEvent: "input.type",
  });
}

export function fileName(id: ModeId): string {
  const path = sessions[id].docPath;
  if (!path) return "未命名.md";
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

export function rootName(id: ModeId): string | null {
  const root = sessions[id].root;
  if (!root) return null;
  const parts = root.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? root;
}

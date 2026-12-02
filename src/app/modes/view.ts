import { EditorView } from "@codemirror/view";
import { silentJump } from "../../editor/silent";
import { currentMode, patch, sessions, views } from "./state";
import type { ModeId, Pane } from "./types";

function viewKey(id: ModeId, pane: Pane): string {
  return `${id}:${pane}`;
}

export function cachedView(id: ModeId, pane: Pane): EditorView | null {
  return views.get(viewKey(id, pane)) ?? null;
}

export function cacheView(id: ModeId, pane: Pane, view: EditorView): void {
  views.set(viewKey(id, pane), view);
}

export function forgetView(id: ModeId, pane: Pane, candidate: EditorView): void {
  if (views.get(viewKey(id, pane)) === candidate) views.delete(viewKey(id, pane));
}

/** 指定栏的编辑器实例；格式栏要改的是自己那一栏。 */
export function viewFor(pane: Pane): EditorView | null {
  const id = currentMode();
  return id ? (views.get(viewKey(id, pane)) ?? null) : null;
}

/** 属性条、格式栏、面板都长在主栏上，所以它们只认主栏的视图。
 *  副栏是纯编辑器：键盘输入与撤销走 CodeMirror 自己的处理。 */
export function activeView(): EditorView | null {
  const id = currentMode();
  if (!id) return null;
  return views.get(viewKey(id, "main")) ?? null;
}

export function focusEditor(): void {
  activeView()?.focus();
}

/** 把光标移到第 line 行并滚到视野中间。搜索结果点击后用它。
 *  带上 silentJump：跳过去只看位置，不把这一行的 markdown 标记翻出来。 */
export function revealLine(line: number): void {
  const target = activeView();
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
  replaceDocIn("main", next);
}

/** 指定某一栏写入；存盘回填 lastmod 时要写到副栏那一份上。 */
export function replaceDocIn(pane: Pane, next: string): void {
  const id = currentMode();
  const target = id ? views.get(viewKey(id, pane)) : null;
  if (!target) {
    if (!id || pane !== "main" || sessions[id].text === next) return;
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

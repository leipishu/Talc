import { currentMode, focusPane, paneTab, patch, sessions, views } from "./state";
import { collectLeaves } from "../../layout/layoutTree";
import { FRONT_MATTER_WRITE } from "../../doc/frontMatterWrite";
import { lastmodSpliceFor } from "../saveBack";
import type { EditorView } from "@codemirror/view";
import type { ModeId, LeafId } from "./types";

function viewKey(id: ModeId, pane: LeafId): string {
  return `${id}:${pane}`;
}

export function cachedView(id: ModeId, pane: LeafId): EditorView | null {
  return views.get(viewKey(id, pane)) ?? null;
}

export function cacheView(id: ModeId, pane: LeafId, view: EditorView): void {
  views.set(viewKey(id, pane), view);
}

export function forgetView(id: ModeId, pane: LeafId, candidate: EditorView): void {
  if (views.get(viewKey(id, pane)) === candidate) views.delete(viewKey(id, pane));
}

/** 叶子被关掉：它缓存的视图没有继续存在的理由（不关就会一直占着编辑器实例）。 */
export function dropView(id: ModeId, leafId: LeafId): void {
  views.delete(viewKey(id, leafId));
}

/** 指定栏的编辑器实例；格式栏要改的是自己那一栏。 */
export function viewFor(pane: LeafId): EditorView | null {
  const id = currentMode();
  return id ? (views.get(viewKey(id, pane)) ?? null) : null;
}

/** 键盘动作（Ctrl+B、右键菜单、大纲跳转）跟着焦点栏走；
 *  属性条与格式栏各自用 viewFor(pane)，不经过这里。
 *
 *  笔记模式自带一套按叶子存的视图缓存（`notes/editor/cache.ts`），不写进上面那张表，
 *  所以由它注册一个查询函数——否则笔记里 activeView() 恒为 null，Ctrl+B 与
 *  右键菜单的格式动作全是空操作。 */
const lookups = new Map<ModeId, () => EditorView | null>();

export function registerViewLookup(id: ModeId, lookup: () => EditorView | null): void {
  lookups.set(id, lookup);
}

export function activeView(): EditorView | null {
  const id = currentMode();
  if (!id) return null;
  // 自带视图缓存的模式（笔记）先走它注册的查询：不能先去读共享会话的 focusPane，
  // 那份投影对笔记是空壳，叶子 id 也对不上。
  const lookup = lookups.get(id);
  if (lookup) return lookup();
  return views.get(viewKey(id, focusPane(id))) ?? null;
}

/** 用最小 splice 替换缓冲，属性面板改 front-matter 时不会跳光标。
 *  没有挂载视图时（面板在编辑器之外、切换模式的空档）直接改会话文本，
 *  否则这次写入会静默消失——用户看到的就是"属性面板写了但没生效"。 */
/** 指定某一栏写入；存盘回填 lastmod 时要写到副栏那一份上。 */
export function replaceDocIn(pane: LeafId, next: string): void {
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
    // 属性面板的写入也走"输入"语义：既进撤销栈，也能和相邻输入合成一步；
    // `.frontmatter` 后缀是给主编辑区那道保护的通行证（见 frontMatterWrite.ts）
    userEvent: FRONT_MATTER_WRITE,
  });
}

/** 存盘写进磁盘后把 `lastmod` 回填到编辑器缓冲：只对这一标签、且缓冲没被并发改过才写。
 *  按布局树找正在显示这一标签的叶子；窗格已切到别的标签或视图未挂载时不动任何视图，
 *  旧 diff 绝不能落到别的文档上。 */
export function applySavedLastmodForTab(
  id: ModeId,
  tabId: string,
  base: string,
  written: string,
): void {
  if (base === written) return;
  const leaf = collectLeaves(sessions[id].layout).find((item) => item.active === tabId);
  if (!leaf) return;
  const target = views.get(viewKey(id, leaf.id));
  if (!target) return;
  const edit = lastmodSpliceFor({
    viewText: target.state.doc.toString(),
    base,
    written,
    currentTabId: paneTab(id, leaf.id),
    savedTabId: tabId,
  });
  if (!edit) return;

  target.dispatch({
    changes: { from: edit.from, to: edit.to, insert: edit.insert },
    userEvent: FRONT_MATTER_WRITE,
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

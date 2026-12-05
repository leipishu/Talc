import { createStore, produce } from "solid-js/store";
import { isLeaf } from "../layout/layoutTree";
import type { LayoutNode } from "../layout/layoutTree";
import { loadWorkspace, WORKSPACE_KEY } from "./session";
import type { NotesTab, NotesWorkspace } from "./types";

export { blankWorkspace, newId, sanitizeTab } from "./session";

export const [workspace, setWorkspace] = createStore<NotesWorkspace>(
  loadWorkspace(window.localStorage),
);

/** 从 store 里真正删掉标签记录。
 *
 *  不能写成 `const copy = { ...workspace.tabs }; delete copy[id]; setWorkspace("tabs", copy)`：
 *  Solid 的 setStore 对对象值是**合并**语义，少掉的键不会消失。记录会一直留着，
 *  之后 openNote 找到这条孤儿，activateTab 又因为它不属于任何叶子直接返回——
 *  表现就是"关过/删过的笔记再也打不开"。删除必须走 produce。 */
export function dropTabs(ids: string[]): void {
  if (ids.length === 0) return;
  setWorkspace(
    produce((state) => {
      for (const id of ids) delete state.tabs[id];
    }),
  );
}

/** 整棵布局树一次性替换。
 *
 *  写回前必须克隆成一批全新的对象。Solid 的 store 用对象身份缓存代理，把树里的
 *  节点搬到新位置（分屏就是"把目标叶子塞进新的 split"）时，旧代理的 $NODE 仍指在
 *  原路径上，于是读到的是新值——`split.first` 会解析成 split 自己，findLeaf 无限递归。
 *  叶子最多 4 个，整棵复制一遍比排查这类自我引用便宜得多。 */
export function setLayout(next: LayoutNode): void {
  setWorkspace("layout", cloneTree(next));
}

function cloneTree(node: LayoutNode): LayoutNode {
  if (isLeaf(node)) {
    return { kind: "leaf", id: node.id, tabs: [...node.tabs], active: node.active };
  }
  return {
    kind: "split",
    id: node.id,
    dir: node.dir,
    ratio: node.ratio,
    first: cloneTree(node.first),
    second: cloneTree(node.second),
  };
}

let timer: number | undefined;
let lastPayload = "";

/** 干净标签不存正文：1 万篇的正文序列化进 localStorage 会直接吃穿配额，
 *  也会让每次切换标签都付一次整份 JSON 的代价。 */
function slim(): NotesWorkspace {
  const tabs: Record<string, NotesTab> = {};
  for (const [id, tab] of Object.entries(workspace.tabs)) {
    tabs[id] = tab.dirty ? tab : { ...tab, text: "", saved: "", stale: tab.path !== null };
  }
  return {
    version: 1,
    vault: workspace.vault,
    layout: workspace.layout,
    tabs,
    activeLeaf: workspace.activeLeaf,
    left: workspace.left,
    right: workspace.right,
    preview: workspace.preview,
    ribbon: workspace.ribbon,
    statusBar: workspace.statusBar,
  };
}

export function persistNow(): void {
  window.clearTimeout(timer);
  timer = undefined;

  let payload: string;
  try {
    payload = JSON.stringify(slim());
  } catch {
    return;
  }
  if (payload === lastPayload) return;

  try {
    window.localStorage.setItem(WORKSPACE_KEY, payload);
    lastPayload = payload;
  } catch {
    // 配额不足时放弃持久化，内存中的会话仍然有效
  }
}

export function schedulePersist(): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(persistNow, 350);
}

export function vaultName(): string | null {
  const root = workspace.vault;
  if (!root) return null;
  const parts = root.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? root;
}

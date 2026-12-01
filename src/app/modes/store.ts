import { createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { MODE_IDS, type ModeId, type ModeSession, type Route } from "./types";

const KEY = "talc.sessions.v2";

function blank(): ModeSession {
  return {
    root: null,
    docPath: null,
    text: "",
    saved: "",
    dirty: false,
    view: "wysiwyg",
    tool: "",
    panelOpen: true,
    panelWidth: 264,
    aside: "",
    asideOpen: true,
    reload: 0,
    scroll: 0,
  };
}

function restore(): Record<ModeId, ModeSession> {
  const out = { blog: blank(), notes: blank(), simple: blank() } as Record<ModeId, ModeSession>;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return out;
    const saved = JSON.parse(raw) as Partial<Record<ModeId, Partial<ModeSession>>>;
    for (const id of MODE_IDS) {
      const item = saved[id];
      if (!item) continue;
      // 旧版本只有 source / live，live 即现在的所见即所得
      const view = (item.view as string) === "live" ? "wysiwyg" : item.view;
      const merged = { ...out[id], ...item, view: view ?? out[id].view };
      // 老数据没有 saved：把恢复出来的文本当成已保存版本
      out[id] = { ...merged, saved: item.saved ?? merged.text, dirty: false };
    }
  } catch {
    // 载荷损坏时从干净状态起步，不阻塞启动
  }
  return out;
}

const params = new URLSearchParams(window.location.search);

function startRoute(): Route {
  const asked = params.get("route");
  return asked === "blog" || asked === "notes" || asked === "simple" ? asked : "home";
}

export const [route, setRoute] = createSignal<Route>(startRoute());
export const [sessions, setSessions] = createStore<Record<ModeId, ModeSession>>(restore());

/** 每个模式一份 CM6 状态：撤销栈、光标、折叠都在里面。 */
const states = new Map<ModeId, EditorState>();

/** 常驻视图缓存：切模式只搬 DOM，不重建编辑器。 */
const views = new Map<ModeId, EditorView>();

export function cachedView(id: ModeId): EditorView | null {
  return views.get(id) ?? null;
}

export function cacheView(id: ModeId, view: EditorView): void {
  views.set(id, view);
}

export function currentMode(): ModeId | null {
  const now = route();
  return now === "home" ? null : now;
}

export function sessionOf(id: ModeId): ModeSession {
  return sessions[id];
}

let persistTimer: number | undefined;

/** 正文每敲一个字都写盘太重，攒一会儿再落盘；仓库与文档路径必须立刻写。 */
function schedulePersist(): void {
  window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(persist, 1200);
}

export function patch(id: ModeId, next: Partial<ModeSession>): void {
  setSessions(id, next);
  if (next.root !== undefined || next.docPath !== undefined) persist();
  else schedulePersist();
}

export function stateFor(id: ModeId): EditorState | null {
  return states.get(id) ?? null;
}

export function saveState(id: ModeId, state: EditorState): void {
  states.set(id, state);
}

export function dropState(id: ModeId): void {
  states.delete(id);
}

export function persist(): void {
  const out: Record<string, ModeSession> = {};
  for (const id of MODE_IDS) out[id] = { ...sessions[id] };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(out));
  } catch {
    // 配额不足时放弃持久化，内存中的会话仍然有效
  }
}

export function enterRoute(next: Route): void {
  if (route() === next) return;
  persist();
  setRoute(next);
}

/** 换一篇文档：丢掉该模式的编辑器状态，强制按新内容重建。 */
export function openDoc(path: string | null, content: string): void {
  const id = currentMode();
  if (!id) return;
  dropState(id);
  patch(id, {
    docPath: path,
    text: content,
    saved: content,
    dirty: false,
    reload: sessions[id].reload + 1,
  });
}

let view: EditorView | null = null;

export function registerView(next: EditorView | null): void {
  view = next;
}

export function focusEditor(): void {
  view?.focus();
}

/** 工具栏需要拿到当前视图来改文档。 */
export function activeView(): EditorView | null {
  return view;
}

/** 用最小 splice 替换缓冲，属性面板改 front-matter 时不会跳光标。 */
export function replaceDoc(next: string): void {
  const target = view;
  if (!target) return;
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

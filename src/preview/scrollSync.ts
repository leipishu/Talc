import type { EditorView } from "@codemirror/view";
import type { CachedBlock } from "./incremental";

/** 编辑器行（1-based）对应的预览块下标：取起始行不大于该行的最后一个块。 */
export function blockIndexForLine(blocks: readonly { line: number }[], editorLine: number): number {
  const target = editorLine - 1;
  let found = 0;
  for (let i = 0; i < blocks.length; i++) {
    if ((blocks[i]?.line ?? 0) <= target) found = i;
    else break;
  }
  return found;
}

/** 预览滚动位置对应的块下标：`tops` 是各块相对滚动容器顶部的偏移（升序）。 */
export function blockIndexForScroll(tops: readonly number[], scrollTop: number): number {
  let found = 0;
  for (let i = 0; i < tops.length; i++) {
    if ((tops[i] ?? 0) <= scrollTop) found = i;
    else break;
  }
  return found;
}

/** 编辑器 ↔ 预览双向滚动同步。
 *
 *  两个方向各自用时间戳挡回声：程序设置滚动位置后 120ms 内忽略另一侧的回调，
 *  避免"我滚你、你又滚我"的抖动循环。测量都相对滚动容器自身，不依赖窗口坐标。 */

const ECHO_GUARD_MS = 120;

function firstElement(entry: CachedBlock): HTMLElement | null {
  for (const node of entry.nodes) {
    if (node.nodeType === 1) return node as HTMLElement;
  }
  return null;
}

function topWithin(element: HTMLElement, scroller: HTMLElement): number {
  return (
    element.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
  );
}

export interface ScrollSyncOptions {
  scroller: () => HTMLElement | undefined;
  blocks: () => readonly CachedBlock[];
  view: () => EditorView | null;
}

export interface ScrollSync {
  setView(view: EditorView | null): void;
  setEntries(entries: readonly CachedBlock[]): void;
  onPreviewScroll(): void;
  dispose(): void;
}

export function createScrollSync(options: ScrollSyncOptions): ScrollSync {
  let view: EditorView | null = null;
  let entries: readonly CachedBlock[] = [];
  let ignoreEditorUntil = 0;
  let ignorePreviewUntil = 0;

  const onEditorScroll = (): void => {
    if (performance.now() < ignoreEditorUntil) return;
    const el = options.scroller();
    const current = options.view();
    if (!el || !current) return;
    const topLine = current.state.doc.lineAt(
      current.lineBlockAtHeight(current.scrollDOM.scrollTop).from,
    ).number;
    const index = blockIndexForLine(entries, topLine);
    const element = entries[index] ? firstElement(entries[index] as CachedBlock) : null;
    if (!element) return;
    ignorePreviewUntil = performance.now() + ECHO_GUARD_MS;
    el.scrollTop = Math.max(0, topWithin(element, el) - 8);
  };

  const setView = (next: EditorView | null): void => {
    if (view === next) return;
    view?.scrollDOM.removeEventListener("scroll", onEditorScroll);
    view = next;
    view?.scrollDOM.addEventListener("scroll", onEditorScroll, { passive: true });
  };

  return {
    setView,
    setEntries(next) {
      entries = next;
    },
    onPreviewScroll() {
      if (performance.now() < ignorePreviewUntil) return;
      const el = options.scroller();
      const current = options.view();
      if (!el || !current || entries.length === 0) return;
      const tops = entries.map((entry) => {
        const element = firstElement(entry);
        return element ? topWithin(element, el) : 0;
      });
      const index = blockIndexForScroll(tops, el.scrollTop);
      const line = (entries[index]?.line ?? 0) + 1;
      const clamped = Math.min(Math.max(1, line), current.state.doc.lines);
      const pos = current.state.doc.line(clamped).from;
      ignoreEditorUntil = performance.now() + ECHO_GUARD_MS;
      current.scrollDOM.scrollTop = Math.max(0, current.lineBlockAt(pos).top - 8);
    },
    dispose() {
      setView(null);
      entries = [];
    },
  };
}

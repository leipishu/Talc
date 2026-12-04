import { EditorView } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";
import { createEffect, on, onCleanup, onMount } from "solid-js";
import { COMPS } from "../../editor/comps";
import { createEditorState } from "../../editor/state";
import { ensureTabText, scheduleSave } from "../io";
import { setCursor } from "../store/status";
import { setTabCursor, setTabScroll, updateTabText } from "../store/tabs";
import { workspace } from "../store/workspace";
import { keepState, keepView, stateOf, viewOf } from "./cache";

function report(state: EditorState, head: number): void {
  const line = state.doc.lineAt(head);
  setCursor({ line: line.number, column: head - line.from + 1 });
}

function build(tabId: string): EditorState {
  const tab = workspace.tabs[tabId];
  return createEditorState(tab?.text ?? "", {
    mode: tab?.mode === "source" ? "source" : "wysiwyg",
    editable: true,
    comps: COMPS,
    onChange: (update) => {
      updateTabText(tabId, update.state.doc.toString());
      scheduleSave(tabId);
      report(update.state, update.state.selection.main.head);
    },
  });
}

/** 把视图切到某个标签。先补读正文，再取缓存状态；等待期间切走了就作废。 */
async function showTab(
  view: EditorView,
  tabId: string,
  focus: boolean,
  current: () => string,
): Promise<void> {
  await ensureTabText(tabId);
  if (current() !== tabId) return;

  const tab = workspace.tabs[tabId];
  if (!tab) return;

  const cached = stateOf(tabId);
  view.setState(cached ?? build(tabId));
  if (!cached && tab.cursor) {
    view.dispatch({ selection: { anchor: tab.cursor.anchor, head: tab.cursor.head } });
  }
  report(view.state, view.state.selection.main.head);

  requestAnimationFrame(() => {
    view.scrollDOM.scrollTop = tab.scroll;
    if (focus) view.focus();
  });
}

/** 一个叶子里的编辑器。
 *
 *  视图按叶子缓存、状态按标签缓存：切标签只是 `setState`（毫秒级），
 *  切回博客再回来时 DOM 直接挂回去，用户看不到重建。
 *  光标只在切标签与失焦时落盘，避免每次方向键都写 store。 */
export function NotesEditor(props: { leafId: string; tabId: string }) {
  let host: HTMLDivElement | undefined;
  let view: EditorView | undefined;
  let frame = 0;

  const onScroll = (): void => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (view) setTabScroll(props.tabId, view.scrollDOM.scrollTop);
    });
  };

  onMount(() => {
    if (!host) return;

    const existing = viewOf(props.leafId);
    if (existing) {
      host.appendChild(existing.dom);
      view = existing;
      void showTab(existing, props.tabId, false, () => props.tabId);
    } else {
      view = new EditorView({
        parent: host,
        state: stateOf(props.tabId) ?? build(props.tabId),
      });
      keepView(props.leafId, view);
      const tab = workspace.tabs[props.tabId];
      if (tab) {
        requestAnimationFrame(() => {
          if (view) view.scrollDOM.scrollTop = tab.scroll;
        });
      }
    }

    view.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
  });

  createEffect(
    on(
      () => props.tabId,
      (next, prev) => {
        if (!view || !prev || prev === next) return;
        keepState(prev, view.state);
        const main = view.state.selection.main;
        setTabCursor(prev, main.anchor, main.head);
        void showTab(view, next, false, () => props.tabId);
      },
      { defer: true },
    ),
  );

  onCleanup(() => {
    if (frame) cancelAnimationFrame(frame);
    if (!view) return;
    view.scrollDOM.removeEventListener("scroll", onScroll);
    keepState(props.tabId, view.state);
    view.dom.remove();
  });

  return <div class="notes-editor" ref={host} />;
}

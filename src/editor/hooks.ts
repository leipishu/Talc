import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { ViewUpdate } from "@codemirror/view";
import { createEffect, on, onCleanup, onMount } from "solid-js";
import { extensions } from "../app/extensions";
import { saveFile } from "../app/document";
import { hydrateRest, whenLoaded } from "../app/hydrate";
import type { ModeContextValue } from "../app/modes/context";
import {
  cacheView,
  cachedView,
  docKey,
  dropState,
  focusPane,
  forgetView,
  paneTab,
  paneText,
  paneView,
  saveState,
  sessions,
  setTabCursor,
  setTabScroll,
  setTabText,
  stateFor,
  tabScroll,
} from "../app/modes/store";
import type { Pane } from "../app/modes/types";
import { settings } from "../app/settings";
import { reportCursor } from "../app/cursor";
import { countWords } from "../app/text";
import { refreshVault, vault } from "../app/vault";
import { saveAttachment } from "../ipc";
import { createEditorState } from "./kit/base";
import { attachments } from "./kit/modules/attachments";
import { completions } from "./kit/modules/completion";
import { selectionBar } from "./kit/modules/selectionBar";
import { COMPS, guttersFor } from "./kit/modes";
import { EditorSession } from "./kit/session";
import type { SessionStore } from "./kit/session";
import { useEditorSync } from "./kit/tabSync";
import { createMirror } from "./mirror";

/** 仓库里所有笔记的名字，喂给 `[[` 补全。 */
function noteNames(): string[] {
  return (vault()?.nodes ?? [])
    .filter((node) => node.kind === "file" && /\.mdx?$/.test(node.name))
    .map((node) => node.name);
}

/** 博客侧的状态存取：主栏的滚动在会话上，副栏的滚动挂在标签上。 */
export function useBlogStore(ctx: ModeContextValue, pane: () => Pane): SessionStore {
  return {
    stateFor: (key) => stateFor(key),
    saveState: (key, state) => saveState(key, state),
    dropState: (key) => dropState(key),
    viewFor: () => cachedView(ctx.id, pane()),
    keepView: (view) => cacheView(ctx.id, pane(), view),
    forgetView: (view) => forgetView(ctx.id, pane(), view),
    scroll: () =>
      pane() === "main" ? ctx.session.scroll : tabScroll(ctx.id, paneTab(ctx.id, pane())),
    saveScroll: (top) => {
      if (pane() === "main") {
        ctx.patch({ scroll: top });
        return;
      }
      const tabId = paneTab(ctx.id, pane());
      if (tabId) setTabScroll(ctx.id, tabId, top);
    },
  };
}

/** 博客的变更处理：字数、脏标记、自动保存；副栏只回写标签，不动会话投影。 */
export function useBlogChange(ctx: ModeContextValue, pane: () => Pane) {
  const textAfter = createMirror();
  let autosave: number | undefined;

  const onUpdate = (update: ViewUpdate): void => {
    const { text, edit } = textAfter(update);
    // 先把字数算掉（只重数改动那一段），页脚与属性条随后读同一个字符串就直接命中
    countWords(text, edit);

    if (pane() !== "main") {
      const tabId = paneTab(ctx.id, "split");
      if (tabId) setTabText(ctx.id, tabId, text);
      return;
    }

    ctx.patch({
      text,
      // 长度不同一定 dirty，长度相同才值得逐字符比
      dirty: text.length !== ctx.session.saved.length || text !== ctx.session.saved,
    });
    if (!settings().editor.blogAutosave) return;
    window.clearTimeout(autosave);
    autosave = window.setTimeout(() => void saveFile(), settings().editor.autosaveDelayMs);
  };

  onCleanup(() => window.clearTimeout(autosave));
  return onUpdate;
}

/** 博客建状态时挂的模块：双链补全、选区工具条、附件粘贴。 */
export function blogBuild(
  ctx: ModeContextValue,
  pane: () => Pane,
  onChange: (update: ViewUpdate) => void,
) {
  return (doc: string): EditorState =>
    createEditorState(doc, {
      mode: paneView(ctx.id, pane()),
      modeId: ctx.id,
      editable: paneTab(ctx.id, pane()) !== "",
      comps: COMPS,
      extra: [
        completions({ names: noteNames }),
        selectionBar,
        // 状态栏的行列号跟着焦点栏走；另一栏的编辑不该改它
        EditorView.updateListener.of((update) => {
          if (!update.selectionSet && !update.docChanged) return;
          if (focusPane(ctx.id) !== pane()) return;
          reportCursor(update.state);
        }),
        attachments({
          root: () => ctx.session.root,
          save: async (name, data) => {
            const root = ctx.session.root;
            return root ? saveAttachment(root, name, data) : data;
          },
          done: () => refreshVault(),
        }),
      ],
      onChange,
    });
}

/** 这一篇上次的光标位置。会话里没有就返回 null（老会话、新标签）。 */
function savedCursor(ctx: ModeContextValue, tabId: string) {
  return sessions[ctx.id].tabs.find((tab) => tab.id === tabId)?.cursor ?? null;
}

/** 把光标放回上次的位置。偏移要夹到当前正文长度以内：
 *  文件在别处被改短过之后，旧偏移会让 CodeMirror 直接抛越界。 */
function restoreCursor(
  ctx: ModeContextValue,
  tabId: string,
  session: EditorSession | undefined,
): void {
  const saved = savedCursor(ctx, tabId);
  const view = session?.current;
  if (!saved || !view) return;
  const max = view.state.doc.length;
  const anchor = Math.min(Math.max(saved.anchor, 0), max);
  const head = Math.min(Math.max(saved.head, 0), max);
  view.dispatch({ selection: { anchor, head } });
}

/** 行号是独立开关，和视图模式分开重配。 */
function useLineNumbers(
  ctx: ModeContextValue,
  pane: () => Pane,
  view: () => EditorView | null,
): void {
  createEffect(() => {
    const numbered = settings().editor.lineNumbers;
    const mode = paneView(ctx.id, pane());
    const target = view();
    if (!target) return;
    void numbered;
    target.dispatch({ effects: COMPS.gutter.reconfigure(guttersFor(mode)) });
  });
}

/** 挂载 + 四条响应式接线：切标签、切模式、行号、外部重载。
 *  生命周期全在 `EditorSession` 里，切标签与切模式的接线在 `kit/tabSync`，
 *  与笔记模式共用同一份。 */
/** 挂载 + 把光标放回上次的位置；焦点栏才更新状态栏的行列号。 */
function resume(session: EditorSession, ctx: ModeContextValue, pane: () => Pane): void {
  session.mount();
  restoreCursor(ctx, paneTab(ctx.id, pane()), session);
  if (focusPane(ctx.id) === pane() && session.current) reportCursor(session.current.state);
}

/** 扩展开关一变，已打开的块立刻跟着开关走（关掉就退回源码块）。 */
function useExtRefresh(session: () => EditorSession | undefined): void {
  createEffect(on(extensions, () => session()?.refresh(), { defer: true }));
}

export function useBlogSession(args: {
  host: () => HTMLElement | undefined;
  ctx: ModeContextValue;
  pane: () => Pane;
  build: (doc: string) => EditorState;
}): { current: () => EditorSession | undefined } {
  const { ctx, pane, build } = args;
  let session: EditorSession | undefined;

  onMount(() => {
    const host = args.host();
    if (!host) return;
    session = new EditorSession({
      host,
      modeId: ctx.id,
      comps: COMPS,
      store: useBlogStore(ctx, pane),
      source: {
        key: () => docKey(ctx.id, paneTab(ctx.id, pane())),
        text: () => paneText(ctx.id, pane()),
        mode: () => paneView(ctx.id, pane()),
      },
      build,
    });
    resume(session, ctx, pane);

    // 恢复出来的标签只有路径：正文补读回来之后原地换掉空文档
    whenLoaded(ctx.id, paneTab(ctx.id, pane()), (text) => session?.adoptText(text));
    hydrateRest(ctx.id); // 其余标签在空闲时补完，切过去就是现成的

    onCleanup(() => session?.destroy());
  });

  useExtRefresh(() => session);

  useEditorSync({
    session: () => session,
    key: () => docKey(ctx.id, paneTab(ctx.id, pane())),
    mode: () => paneView(ctx.id, pane()),
    // 切走之前记下光标：切回来要落在原处
    beforeLeave: (prev) => {
      const view = session?.current;
      if (!view) return;
      const main = view.state.selection.main;
      setTabCursor(ctx.id, prev, main.anchor, main.head);
    },
    afterOpen: (next) => {
      whenLoaded(ctx.id, paneTab(ctx.id, pane()), (text) => session?.adoptText(text));
      restoreCursor(ctx, next, session);
      if (focusPane(ctx.id) === pane() && session?.current) {
        reportCursor(session.current.state);
      }
    },
  });

  useLineNumbers(ctx, pane, () => session?.current ?? null);

  createEffect(
    on(
      () => ctx.session.reload,
      () => {
        if (paneTab(ctx.id, pane()) !== ctx.session.reloadTab) return;
        session?.reset(paneText(ctx.id, pane()));
      },
      { defer: true },
    ),
  );

  return { current: () => session };
}

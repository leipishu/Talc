import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { ViewUpdate } from "@codemirror/view";
import { createEffect, on, onCleanup, onMount } from "solid-js";
import { saveFile } from "../app/document";
import { hydrateRest, whenLoaded } from "../app/hydrate";
import type { ModeContextValue } from "../app/modes/context";
import {
  cacheView,
  cachedView,
  docKey,
  dropState,
  forgetView,
  paneTab,
  paneText,
  saveState,
  setTabScroll,
  setTabText,
  stateFor,
  tabScroll,
} from "../app/modes/store";
import type { Pane } from "../app/modes/types";
import { settings } from "../app/settings";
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
    if (!settings().autosave) return;
    window.clearTimeout(autosave);
    autosave = window.setTimeout(() => void saveFile(), 2000);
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
      mode: ctx.session.view,
      editable: paneTab(ctx.id, pane()) !== "",
      comps: COMPS,
      extra: [
        completions({ names: noteNames }),
        selectionBar,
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

/** 行号是独立开关，和视图模式分开重配。 */
function useLineNumbers(ctx: ModeContextValue, view: () => EditorView | null): void {
  createEffect(() => {
    const numbered = settings().lineNumbers;
    const mode = ctx.session.view;
    const target = view();
    if (!target) return;
    void numbered;
    target.dispatch({ effects: COMPS.gutter.reconfigure(guttersFor(mode)) });
  });
}

/** 切标签：换状态；目标标签的正文可能还在补读，读到了再填进空文档。 */
function useTabSwitch(
  ctx: ModeContextValue,
  pane: () => Pane,
  session: () => EditorSession | undefined,
): void {
  createEffect(
    on(
      () => docKey(ctx.id, paneTab(ctx.id, pane())),
      () => {
        session()?.open();
        whenLoaded(ctx.id, paneTab(ctx.id, pane()), (text) => {
          session()?.adoptText(text);
          return true;
        });
      },
      { defer: true },
    ),
  );
}

/** 挂载 + 四条响应式接线：切标签、切模式、行号、外部重载。
 *  生命周期全在 `EditorSession` 里，这里只负责"什么时候调它"。 */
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
      comps: COMPS,
      store: useBlogStore(ctx, pane),
      source: {
        key: () => docKey(ctx.id, paneTab(ctx.id, pane())),
        text: () => paneText(ctx.id, pane()),
        mode: () => ctx.session.view,
      },
      build,
    });
    session.mount();

    // 恢复出来的标签只有路径：正文补读回来之后原地换掉空文档
    whenLoaded(ctx.id, paneTab(ctx.id, pane()), (text) => {
      session?.adoptText(text);
      return true;
    });
    hydrateRest(ctx.id); // 其余标签在空闲时补完，切过去就是现成的

    onCleanup(() => session?.destroy());
  });

  useTabSwitch(ctx, pane, () => session);

  createEffect(
    on(
      () => ctx.session.view,
      (mode) => session?.setMode(mode),
      { defer: true },
    ),
  );

  useLineNumbers(ctx, () => session?.current ?? null);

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

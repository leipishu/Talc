import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { ViewUpdate } from "@codemirror/view";
import { createEffect, on, onCleanup, onMount } from "solid-js";
import { extensions } from "../app/extensions";
import { scheduleAutosave } from "../app/autosave";
import { hydrateRest, tabStale, whenLoaded } from "../app/hydrate";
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
  tabById,
} from "../app/modes/store";
import type { LeafId } from "../app/modes/types";
import { settings } from "../app/settings";
import { reportCursor } from "../app/cursor";
import { refreshVault, vault } from "../app/vault";
import { exportTableFromEditor } from "../app/export/table";
import { setTableExport } from "./tableExport";
import { saveAttachment, saveAttachmentRaw, siteAssetDirs } from "../ipc";
import { createEditorState } from "./kit/base";
import { attachments } from "./kit/modules/attachments";
import { blogMarkdown } from "./imageMarkdown";
import { completions } from "./kit/modules/completion";
import { COMPS, guttersFor } from "./kit/modes";
import { EditorSession } from "./kit/session";
import type { SessionStore } from "./kit/session";
import { useEditorSync } from "./kit/tabSync";
import { useGitDiff } from "./gitBaseline";
import { createMirror } from "./mirror";
import { notePathReader } from "./notePath";
import { docKeyReader } from "./docKey";

/** 仓库里所有笔记的名字，喂给 `[[` 补全。 */
function noteNames(): string[] {
  return (vault()?.nodes ?? [])
    .filter((node) => node.kind === "file" && /\.mdx?$/.test(node.name))
    .map((node) => node.name);
}

/** 博客侧的状态存取：滚动位置挂在标签上，切回来才回到原处。 */
export function useBlogStore(ctx: ModeContextValue, pane: () => LeafId): SessionStore {
  return {
    stateFor: (key) => stateFor(key),
    saveState: (key, state) => saveState(key, state),
    dropState: (key) => dropState(key),
    viewFor: () => cachedView(ctx.id, pane()),
    keepView: (view) => cacheView(ctx.id, pane(), view),
    forgetView: (view) => forgetView(ctx.id, pane(), view),
    scroll: () => tabScroll(ctx.id, paneTab(ctx.id, pane())),
    saveScroll: (top) => {
      const tabId = paneTab(ctx.id, pane());
      if (tabId) setTabScroll(ctx.id, tabId, top);
    },
  };
}

/** 博客的变更处理：字数、脏标记、自动保存；非焦点栏只回写标签，不动会话投影。 */
export function useBlogChange(ctx: ModeContextValue, pane: () => LeafId) {
  const textAfter = createMirror();

  const onUpdate = (update: ViewUpdate): void => {
    const { text } = textAfter(update);

    const tabId = paneTab(ctx.id, pane());
    if (focusPane(ctx.id) !== pane()) {
      if (tabId) setTabText(ctx.id, tabId, text);
      return;
    }

    // 长度不同一定 dirty，长度相同才值得逐字符比
    const dirty = text.length !== ctx.session.saved.length || text !== ctx.session.saved;
    ctx.patch({ text, dirty });
    // 自动保存按标签登记：定时器触发时焦点可能已经换到另一栏，
    // 甚至已经切到别的模式——所以存的是"这一篇"，不是"当前这一栏"。
    // 未命名文档没有路径，存盘会弹"另存为"，先攒着等用户显式保存。
    if (!dirty || !ctx.session.docPath || !settings().editor.blogAutosave) return;
    if (tabId) scheduleAutosave(ctx.id, tabId, settings().editor.autosaveDelayMs);
  };

  return onUpdate;
}

/** 博客建状态时挂的模块：双链补全、选区工具条、附件粘贴。 */
export function blogBuild(
  ctx: ModeContextValue,
  pane: () => LeafId,
  onChange: (update: ViewUpdate) => void,
) {
  return (doc: string): EditorState => {
    const tabId = paneTab(ctx.id, pane());
    return createEditorState(doc, {
      mode: paneView(ctx.id, pane()),
      modeId: ctx.id,
      // 恢复出来的 stale 标签正文还没到，读盘完成前只读，防止在空文档上敲字后被补读覆盖
      editable: tabId !== "" && !tabStale(ctx.id, tabId),
      comps: COMPS,
      extra: [
        // 图片相对路径按"这一篇所在目录"解析：闭包读当前标签，切篇不用重配
        notePathReader.of(() => tabById(ctx.id, paneTab(ctx.id, pane()))?.path ?? ""),
        docKeyReader.of(() => docKey(ctx.id, paneTab(ctx.id, pane()))),
        completions({ names: noteNames }),
        // 状态栏的行列号跟着焦点栏走；另一栏的编辑不该改它
        EditorView.updateListener.of((update) => {
          if (!update.selectionSet && !update.docChanged) return;
          if (focusPane(ctx.id) !== pane()) return;
          reportCursor(update.state);
        }),
        attachments({
          root: () => ctx.session.root,
          // 落点跟着框架走：Hugo 的 static/images、Hexo 的 source/images……
          target: async () => {
            const list = await siteAssetDirs(ctx.session.root ?? "").catch(() => []);
            const pick = list.find((item) => item.recommended) ?? list[0];
            return pick ? { dir: pick.path, url: pick.url } : { dir: "assets", url: "/assets" };
          },
          save: async (name, data, dir) => {
            const root = ctx.session.root;
            return root ? saveAttachment(root, name, data, dir) : data;
          },
          // 直通路径：字节直接过 IPC。示例库没有根，抛错让调用方回退到 data URL
          saveBytes: (name, bytes, dir) =>
            saveAttachmentRaw(ctx.session.root ?? "", name, bytes, dir),
          link: blogMarkdown,
          done: () => refreshVault(),
        }),
      ],
      onChange,
    });
  };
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
  pane: () => LeafId,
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

/** 行号与 git diff 都属于"源码视图的外壳"，一起接线。
 *  返回的函数在状态被整体重建之后把 diff 基线补回去。 */
function useEditorChrome(
  ctx: ModeContextValue,
  pane: () => LeafId,
  session: () => EditorSession | undefined,
): () => void {
  useLineNumbers(ctx, pane, () => session()?.current ?? null);
  return useGitDiff(ctx, pane, session);
}

/** 挂载 + 四条响应式接线：切标签、切模式、行号、外部重载。
 *  生命周期全在 `EditorSession` 里，切标签与切模式的接线在 `kit/tabSync`，
 *  与笔记模式共用同一份。 */
/** 挂载 + 把光标放回上次的位置；焦点栏才更新状态栏的行列号。 */
function resume(session: EditorSession, ctx: ModeContextValue, pane: () => LeafId): void {
  session.mount();
  restoreCursor(ctx, paneTab(ctx.id, pane()), session);
  if (focusPane(ctx.id) === pane() && session.current) reportCursor(session.current.state);
}

/** 外部重载：这一篇被别处改过、用户点了「载入磁盘」，就整篇换掉（撤销栈一起丢）。 */
function useReload(
  ctx: ModeContextValue,
  pane: () => LeafId,
  session: () => EditorSession | undefined,
): void {
  createEffect(
    on(
      () => ctx.session.reload,
      () => {
        if (paneTab(ctx.id, pane()) !== ctx.session.reloadTab) return;
        session()?.reset(paneText(ctx.id, pane()));
      },
      { defer: true },
    ),
  );
}

/** 扩展开关一变，已打开的块立刻跟着开关走（关掉就退回源码块）。 */
function useExtRefresh(session: () => EditorSession | undefined): void {
  createEffect(on(extensions, () => session()?.refresh(), { defer: true }));
}

/** 表格工具条上的导出：绑定到这一栏的视图，分屏时两栏各导各的。 */
function useTableExport(ctx: ModeContextValue, pane: () => LeafId, session: EditorSession): void {
  const view = session.viewOf();
  if (!view) return;
  onCleanup(
    setTableExport(view, (data) => {
      // 标签是活的：这里不能把挂载时那一篇的路径闭包进来
      const tab = tabById(ctx.id, paneTab(ctx.id, pane()));
      void exportTableFromEditor(tab?.path ?? null, data);
    }),
  );
}

export function useBlogSession(args: {
  host: () => HTMLElement | undefined;
  ctx: ModeContextValue;
  pane: () => LeafId;
  build: (doc: string) => EditorState;
}): { current: () => EditorSession | undefined } {
  const { ctx, pane, build } = args;
  let session: EditorSession | undefined;
  // 状态重建之后要补的东西（diff 基线）：会话建得比接线早，用一层转发接上
  const rebuild: { reapply?: () => void } = {};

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
      onRebuild: () => rebuild.reapply?.(),
    });
    resume(session, ctx, pane);

    useTableExport(ctx, pane, session);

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

  rebuild.reapply = useEditorChrome(ctx, pane, () => session);
  useReload(ctx, pane, () => session);

  return { current: () => session };
}

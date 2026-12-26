import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { ViewUpdate } from "@codemirror/view";
import { createEffect, on, onCleanup, onMount } from "solid-js";
import { extensions } from "../../app/extensions";
import { createEditorState } from "../../editor/kit/base";
import { attachments } from "../../editor/kit/modules/attachments";
import { noteMarkdown } from "../../editor/imageMarkdown";
import { completions } from "../../editor/kit/modules/completion";
import { COMPS } from "../../editor/kit/modes";
import { EditorSession } from "../../editor/kit/session";
import { useEditorSync } from "../../editor/kit/tabSync";
import type { SessionStore } from "../../editor/kit/session";
import { createMirror } from "../../editor/mirror";
import { notePathReader } from "../../editor/notePath";
import { docKeyReader } from "../../editor/docKey";
import { wikiLinkHooks } from "../../editor/linkEdit";
import { mark, measure } from "../../perf/marks";
import { saveAttachmentBytes, saveAttachmentFile } from "../fs";
import { ensureTabText, hydrateRest, saveTab, scheduleSave } from "../io";
import { resolveTarget } from "../index/lookup";
import { openWikiTarget } from "../links/open";
import { bumpFs, noteNames, setCursor } from "../store/status";
import { setTabCursor, setTabScroll, updateTabText } from "../store/tabs";
import { workspace } from "../store/workspace";
import { exportTableFromEditor } from "../../app/export/table";
import { setTableExport } from "../../editor/tableExport";
import { notesConfig } from "../store/config";
import { dropState, keepState, keepView, stateOf, viewOf } from "./cache";
import { notesWikiSource } from "./linkComplete";
import { wikiLinks } from "./wikiLinks";

/** 笔记侧的状态存取：状态按标签、视图按叶子。
 *  `tabId` 是访问器——叶子里的编辑器实例在切标签时不会重建。 */
export function useNotesStore(leafId: string, tabId: () => string): SessionStore {
  return {
    stateFor: (key) => stateOf(key),
    saveState: (key, state) => keepState(key, state),
    dropState: (key) => dropState(key),
    viewFor: () => viewOf(leafId),
    keepView: (view) => keepView(leafId, view),
    // 视图按叶子复用，卸载时不能丢：下次挂载要直接搬回来
    forgetView: () => undefined,
    scroll: () => workspace.tabs[tabId()]?.scroll ?? 0,
    saveScroll: (top) => {
      const id = tabId();
      if (id) setTabScroll(id, top);
    },
  };
}

/** 笔记的变更处理：写回当前标签、排保存、更新状态栏光标。
 *  标签必须在回调执行时读——回调是随编辑器创建一次、长期复用的。 */
export function useNotesChange(tabId: () => string): (update: ViewUpdate) => void {
  const textAfter = createMirror();

  return (update) => {
    const { text } = textAfter(update);

    const id = tabId();
    if (!id) return;
    updateTabText(id, text);
    scheduleSave(id);
  };
}

/** 笔记建状态时挂的模块：双链补全、斜杠菜单、选区工具条、附件粘贴。 */
export function notesBuild(
  tabId: () => string,
  onChange: (update: ViewUpdate) => void,
): (doc: string) => EditorState {
  return (doc) =>
    createEditorState(doc, {
      mode: workspace.tabs[tabId()]?.mode ?? "wysiwyg",
      modeId: "notes",
      // 补读完成前只读：防止在空文档上敲字后被磁盘旧文本覆盖
      editable: workspace.tabs[tabId()]?.stale !== true,
      comps: COMPS,
      extra: [
        // 嵌入按"这一篇所在目录"解析相对目标：闭包每次读当前标签，换篇不用重配
        notePathReader.of(() => workspace.tabs[tabId()]?.path ?? ""),
        docKeyReader.of(() => tabId()),
        completions({
          names: noteNames,
          wiki: notesWikiSource(() => workspace.tabs[tabId()]?.path ?? ""),
        }),
        wikiLinks(() => workspace.tabs[tabId()]?.path ?? ""),
        // 表格里的双链复用正文的解析与跳转，不另写一套
        wikiLinkHooks.of({
          resolved: (target, from) =>
            resolveTarget(from, target.split("#")[0].split("^")[0].trim()) !== null,
          open: (target) => {
            void openWikiTarget(target);
          },
        }),
        // 光标位置单独听 selection：状态栏的行列号不该等到下一次输入才更新
        EditorView.updateListener.of((update) => {
          if (!update.selectionSet && !update.docChanged) return;
          if (update.docChanged) measure("notes:key", "notes:key-start");
          const head = update.state.selection.main.head;
          const line = update.state.doc.lineAt(head);
          setCursor({ line: line.number, column: head - line.from + 1 });
        }),
        attachments({
          root: () => workspace.vault,
          target: async () => {
            const dir = (notesConfig().attachmentDir || "assets").replace(/\/+$/, "");
            return { dir, url: `/${dir}` };
          },
          save: (name, data, dir) => saveAttachmentFile(workspace.vault ?? "", name, data, dir),
          saveBytes: (name, bytes, dir) =>
            saveAttachmentBytes(workspace.vault ?? "", name, bytes, dir),
          link: (rel) => noteMarkdown(rel),
          done: () => bumpFs(),
        }),
        // 键盘到状态更新：埋点只在 ?profile=1 时生效，生产是空调用
        EditorView.domEventHandlers({
          keydown: () => {
            mark("notes:key-start");
            return false;
          },
        }),
      ],
      onChange,
    });
}

/** 光标是标签级状态：缓存状态里自带一份，新建出来的状态要靠它补回上次的位置。
 *
 *  位置必须夹到当前正文长度以内：文件在别处被改短过之后，旧偏移会超出文档，
 *  CodeMirror 会直接抛 "Selection points outside of document"——补读回来的正文
 *  明明在，用户看到的却是一次加载报错。 */
function restoreCursor(tabId: string, current: () => EditorSession | undefined): void {
  const cursor = workspace.tabs[tabId]?.cursor;
  const view = current()?.current;
  if (!cursor || !view) return;
  const max = view.state.doc.length;
  const anchor = Math.min(Math.max(cursor.anchor, 0), max);
  const head = Math.min(Math.max(cursor.head, 0), max);
  view.dispatch({ selection: { anchor, head } });
}

/** 补读正文之后再换掉空文档。恢复出来的标签只有路径，挂载时是空文档。
 *
 *  读盘是异步的，期间用户可能已经切到别的标签：那份正文属于发起补读的那一篇，
 *  不能塞进当前正在显示的文档。 */
function hydrate(tabId: string, current: () => EditorSession | undefined): void {
  // 图片标签没有正文可补读，也没有编辑器实例
  if (workspace.tabs[tabId]?.kind === "image") return;
  void ensureTabText(tabId).then(() => {
    const session = current();
    if (!session || session.documentKey !== tabId) return;
    const text = workspace.tabs[tabId]?.text;
    if (text === undefined) return;
    session.adoptText(text);
    restoreCursor(tabId, current);
  });
}

/** 挂载 + 两条接线：切标签、切模式。两条都在 `kit/tabSync`，与博客共用。
 *
 *  `tabId` 是访问器而不是字符串：叶子切换标签时不重建编辑器组件，
 *  只有每次读的时候取值，`EditorSession` 才会看到新的文档键。 */
export function useNotesSession(args: {
  host: () => HTMLElement | undefined;
  leafId: string;
  tabId: () => string;
  build: (doc: string) => EditorState;
}): { current: () => EditorSession | undefined } {
  const { leafId, tabId, build } = args;
  let session: EditorSession | undefined;
  const current = (): EditorSession | undefined => session;

  onMount(() => {
    const host = args.host();
    if (!host) return;
    session = new EditorSession({
      host,
      modeId: "notes",
      comps: COMPS,
      store: useNotesStore(leafId, tabId),
      source: {
        key: () => tabId(),
        text: () => workspace.tabs[tabId()]?.text ?? "",
        mode: () => workspace.tabs[tabId()]?.mode ?? "wysiwyg",
      },
      build,
    });
    session.mount();

    // 表格工具条上的导出：绑定到这一栏的视图
    const view = session.viewOf();
    if (view) {
      const off = setTableExport(view, (data) => {
        // 标签是活的：路径要现取，不能闭包挂载时那一篇
        const tab = workspace.tabs[tabId()];
        void exportTableFromEditor(tab?.path ?? null, data);
      });
      onCleanup(off);
    }

    hydrate(tabId(), current);
    hydrateRest(); // 其余标签在空闲时补完，切过去就是现成的
    onCleanup(() => session?.destroy());
  });

  // 扩展开关一变，已打开的块立刻跟着开关走
  createEffect(on(extensions, () => session?.refresh(), { defer: true }));

  useEditorSync({
    session: () => session,
    key: () => tabId(),
    mode: () => workspace.tabs[tabId()]?.mode ?? "wysiwyg",
    // 切走之前记下光标并落盘：切走之后可能再也不回来
    beforeLeave: (prev) => {
      const view = session?.current;
      if (view) {
        const main = view.state.selection.main;
        setTabCursor(prev, main.anchor, main.head);
      }
      void saveTab(prev);
    },
    afterOpen: (next) => {
      measure("notes:tab", "notes:tab-start");
      hydrate(next, current);
    },
  });

  return { current };
}

import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, drawSelection, keymap, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { bracketMatching } from "@codemirror/language";
import { autocompletion } from "@codemirror/autocomplete";
import { vim } from "@replit/codemirror-vim";
import { createEffect, on, onCleanup, onMount } from "solid-js";
import type { Extension } from "@codemirror/state";
import type { ViewMode } from "../app/modes/types";
import { useMode } from "../app/modes/context";
import type { ModeContextValue } from "../app/modes/context";
import {
  cacheView,
  cachedView,
  dropState,
  registerView,
  saveState,
  stateFor,
} from "../app/modes/store";
import { saveFile } from "../app/document";
import { settings } from "../app/settings";
import { vimMode } from "../app/store";
import { liveTheme, markdownHighlight, sourceTheme } from "./cmTheme";
import { livePreview } from "./livePreview";
import { wikiCompletions } from "./wikiComplete";

/** 源码不挂任何装饰；另外两种只差"标记是否隐藏"。 */
function decorationsFor(mode: ViewMode): Extension {
  return mode === "source" ? [] : livePreview(mode);
}

function themeFor(mode: ViewMode) {
  return mode === "source" ? sourceTheme : liveTheme;
}

/** 源码模式给行号，另外两种保持无干扰。 */
function guttersFor(mode: ViewMode): Extension {
  return mode === "source" && settings().lineNumbers ? lineNumbers() : [];
}

interface StateDeps {
  mode: ViewMode;
  vimOn: boolean;
  font: Compartment;
  deco: Compartment;
  vimC: Compartment;
  gutter: Compartment;
  onChange: (doc: string) => void;
}

function createState(doc: string, deps: StateDeps): EditorState {
  return EditorState.create({
    doc,
    extensions: [
      history(),
      drawSelection(),
      bracketMatching(),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      markdownHighlight,
      autocompletion({ override: [wikiCompletions] }),
      EditorView.lineWrapping,
      deps.font.of(themeFor(deps.mode)),
      deps.deco.of(decorationsFor(deps.mode)),
      deps.gutter.of(guttersFor(deps.mode)),
      deps.vimC.of(deps.vimOn ? vim() : []),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) deps.onChange(update.state.doc.toString());
      }),
    ],
  });
}

/** 视图模式的切换靠 compartment 重配置，不重建文档，撤销栈不受影响。 */
function syncExtensions(
  current: () => EditorView | undefined,
  ctx: ModeContextValue,
  comps: Pick<StateDeps, "font" | "deco" | "vimC" | "gutter">,
): void {
  createEffect(() => {
    const mode = ctx.session.view;
    current()?.dispatch({
      effects: [
        comps.font.reconfigure(themeFor(mode)),
        comps.deco.reconfigure(decorationsFor(mode)),
        comps.gutter.reconfigure(guttersFor(mode)),
      ],
    });
  });

  createEffect(() => {
    const enabled = vimMode();
    current()?.dispatch({ effects: comps.vimC.reconfigure(enabled ? vim() : []) });
  });

  createEffect(() => {
    const on = settings().lineNumbers;
    const mode = ctx.session.view;
    current()?.dispatch({ effects: comps.gutter.reconfigure(guttersFor(mode)) });
    void on;
  });
}

/** 复用缓存的视图，没有就按存档或当前文本新建。 */
function mountView(
  host: HTMLDivElement,
  ctx: ModeContextValue,
  build: (doc: string) => EditorState,
): EditorView {
  const existing = cachedView(ctx.id);
  if (existing) {
    host.appendChild(existing.dom);
    // 停用期间文档可能被换掉（比如从面板打开另一篇）
    if (existing.state.doc.toString() !== ctx.session.text) {
      existing.setState(build(ctx.session.text));
    }
    return existing;
  }

  const saved = stateFor(ctx.id);
  const restored =
    saved && saved.doc.toString() === ctx.session.text ? saved : build(ctx.session.text);
  const created = new EditorView({ parent: host, state: restored });
  cacheView(ctx.id, created);
  return created;
}

/** 每个模式一个常驻视图：切模式只是把 DOM 挪回挂载点，
 *  不重建编辑器、不重新解析文档，所以切换没有卡顿。 */
export function Editor() {
  const ctx = useMode();
  let host: HTMLDivElement | undefined;
  let view: EditorView | undefined;

  const font = new Compartment();
  const deco = new Compartment();
  const vimC = new Compartment();
  const gutter = new Compartment();

  let autosave: number | undefined;

  const build = (doc: string) =>
    createState(doc, {
      mode: ctx.session.view,
      vimOn: vimMode(),
      font,
      deco,
      vimC,
      gutter,
      onChange: (text) => {
        ctx.patch({ text, dirty: text !== ctx.session.saved });
        if (!settings().autosave) return;
        window.clearTimeout(autosave);
        autosave = window.setTimeout(() => void saveFile(), 2000);
      },
    });

  onMount(() => {
    if (!host) return;

    view = mountView(host, ctx, build);
    registerView(view);
    view.requestMeasure();

    const scroll = ctx.session.scroll;
    if (scroll > 0) {
      requestAnimationFrame(() => {
        if (view) view.scrollDOM.scrollTop = scroll;
      });
    }

    syncExtensions(() => view, ctx, { font, deco, vimC, gutter });

    createEffect(
      on(
        () => ctx.session.reload,
        () => {
          if (!view) return;
          view.setState(build(ctx.session.text));
          dropState(ctx.id);
        },
        { defer: true },
      ),
    );

    onCleanup(() => {
      window.clearTimeout(autosave);
      if (!view) return;
      saveState(ctx.id, view.state);
      ctx.patch({ scroll: view.scrollDOM.scrollTop });
      registerView(null);
      // 不销毁：视图留给下次挂载，切换模式才不会重建
      view.dom.remove();
    });
  });

  return <div class="editor-host" ref={host} />;
}

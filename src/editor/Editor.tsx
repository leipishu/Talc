import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, drawSelection, keymap, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { bracketMatching } from "@codemirror/language";
import { autocompletion } from "@codemirror/autocomplete";
import { createEffect, on, onCleanup, onMount } from "solid-js";
import type { Extension } from "@codemirror/state";
import type { ViewMode } from "../app/modes/types";
import { useMode } from "../app/modes/context";
import type { ModeContextValue } from "../app/modes/context";
import {
  cacheView,
  cachedView,
  docKey,
  dropState,
  registerView,
  saveState,
  stateFor,
  unregisterView,
} from "../app/modes/store";
import { saveFile } from "../app/document";
import { settings } from "../app/settings";
import { liveTheme, markdownHighlight, sourceTheme } from "./cmTheme";
import { livePreview } from "./livePreview";
import { wikiCompletions } from "./wikiComplete";

interface Comps {
  font: Compartment;
  deco: Compartment;
  gutter: Compartment;
}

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

function applyMode(view: EditorView, mode: ViewMode, comps: Comps): void {
  view.dispatch({
    effects: [
      comps.font.reconfigure(themeFor(mode)),
      comps.deco.reconfigure(decorationsFor(mode)),
      comps.gutter.reconfigure(guttersFor(mode)),
    ],
  });
}

interface StateDeps extends Comps {
  mode: ViewMode;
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
  comps: Comps,
): void {
  createEffect(() => {
    const mode = ctx.session.view;
    const view = current();
    if (view) applyMode(view, mode, comps);
  });

  createEffect(() => {
    const numbered = settings().lineNumbers;
    const mode = ctx.session.view;
    current()?.dispatch({ effects: comps.gutter.reconfigure(guttersFor(mode)) });
    void numbered;
  });
}

function scrollTo(view: EditorView, scroll: number): void {
  if (scroll <= 0) return;
  requestAnimationFrame(() => {
    view.scrollDOM.scrollTop = scroll;
  });
}

/** 复用缓存的视图；同一模式的视图会在多个标签之间复用，状态由调用方按 key 换。 */
function mountView(
  host: HTMLDivElement,
  ctx: ModeContextValue,
  key: string,
  build: (doc: string) => EditorState,
): EditorView {
  const existing = cachedView(ctx.id);
  if (existing) {
    host.appendChild(existing.dom);
    const saved = stateFor(key);
    if (saved) {
      if (existing.state !== saved) existing.setState(saved);
    } else if (existing.state.doc.toString() !== ctx.session.text) {
      // 停用期间文档可能被换掉（比如从面板打开另一篇）
      existing.setState(build(ctx.session.text));
    }
    return existing;
  }

  const created = new EditorView({ parent: host, state: stateFor(key) ?? build(ctx.session.text) });
  cacheView(ctx.id, created);
  return created;
}

/** 换标签：把当前状态存档，再取出目标标签的状态（没有就按文本新建）。 */
function watchTabs(
  ctx: ModeContextValue,
  comps: Comps,
  current: () => EditorView | undefined,
  keyRef: { value: string },
  build: (doc: string) => EditorState,
): void {
  createEffect(
    on(
      () => docKey(ctx.id),
      (next) => {
        const view = current();
        if (!view || next === keyRef.value) return;
        saveState(keyRef.value, view.state);
        keyRef.value = next;
        view.setState(stateFor(next) ?? build(ctx.session.text));
        // 每个标签的状态里各存了一份视图模式，恢复后要按当前模式重配一次
        applyMode(view, ctx.session.view, comps);
        view.requestMeasure();
        scrollTo(view, ctx.session.scroll);
      },
      { defer: true },
    ),
  );
}

/** 同一篇文档被外部改写：丢弃撤销栈，按新文本重建。 */
function watchReload(
  ctx: ModeContextValue,
  current: () => EditorView | undefined,
  keyRef: { value: string },
  build: (doc: string) => EditorState,
): void {
  createEffect(
    on(
      () => ctx.session.reload,
      () => {
        const view = current();
        if (!view) return;
        dropState(keyRef.value);
        view.setState(build(ctx.session.text));
      },
      { defer: true },
    ),
  );
}

/** 每个模式一个常驻视图：切模式只是把 DOM 挪回挂载点，
 *  不重建编辑器、不重新解析文档，所以切换没有卡顿。
 *  标签切换换的是 EditorState，撤销栈按标签各自保留。 */
export function Editor() {
  const ctx = useMode();
  let host: HTMLDivElement | undefined;
  let view: EditorView | undefined;

  const comps: Comps = {
    font: new Compartment(),
    deco: new Compartment(),
    gutter: new Compartment(),
  };
  const keyRef = { value: docKey(ctx.id) };
  let autosave: number | undefined;

  const build = (doc: string) =>
    createState(doc, {
      ...comps,
      mode: ctx.session.view,
      onChange: (text) => {
        // 改回原样就该自动消失，不做"只要动过就一直脏"的处理
        ctx.patch({ text, dirty: text !== ctx.session.saved });
        if (!settings().autosave) return;
        window.clearTimeout(autosave);
        autosave = window.setTimeout(() => void saveFile(), 2000);
      },
    });

  onMount(() => {
    if (!host) return;

    view = mountView(host, ctx, keyRef.value, build);
    registerView(view);
    view.requestMeasure();
    scrollTo(view, ctx.session.scroll);

    syncExtensions(() => view, ctx, comps);
    watchTabs(ctx, comps, () => view, keyRef, build);
    watchReload(ctx, () => view, keyRef, build);

    onCleanup(() => {
      window.clearTimeout(autosave);
      if (!view) return;
      saveState(keyRef.value, view.state);
      ctx.patch({ scroll: view.scrollDOM.scrollTop });
      unregisterView(view);
      // 不销毁：视图留给下次挂载，切换模式才不会重建
      view.dom.remove();
    });
  });

  return <div class="editor-host" ref={host} />;
}

import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, drawSelection, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { bracketMatching } from "@codemirror/language";
import { autocompletion } from "@codemirror/autocomplete";
import { vim } from "@replit/codemirror-vim";
import { Show, createEffect, on, onCleanup, onMount } from "solid-js";
import type { Extension } from "@codemirror/state";
import type { ViewMode } from "../app/modes/types";
import { useMode } from "../app/modes/context";
import type { ModeContextValue } from "../app/modes/context";
import { dropState, registerView, saveState, stateFor } from "../app/modes/store";
import { vimMode } from "../app/store";
import { liveTheme, markdownHighlight, sourceTheme } from "./cmTheme";
import { livePreview } from "./livePreview";
import { wikiCompletions } from "./wikiComplete";
import { Toolbar } from "../ui/editor/Toolbar";

/** 源码不挂任何装饰；另外两种只差"标记是否隐藏"。 */
function decorationsFor(mode: ViewMode): Extension {
  return mode === "source" ? [] : livePreview(mode);
}

function themeFor(mode: ViewMode) {
  return mode === "source" ? sourceTheme : liveTheme;
}

interface StateDeps {
  mode: ViewMode;
  vimOn: boolean;
  font: Compartment;
  deco: Compartment;
  vimC: Compartment;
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
  comps: Pick<StateDeps, "font" | "deco" | "vimC">,
): void {
  createEffect(() => {
    const mode = ctx.session.view;
    current()?.dispatch({
      effects: [
        comps.font.reconfigure(themeFor(mode)),
        comps.deco.reconfigure(decorationsFor(mode)),
      ],
    });
  });

  createEffect(() => {
    const enabled = vimMode();
    current()?.dispatch({ effects: comps.vimC.reconfigure(enabled ? vim() : []) });
  });
}

/** 每个模式一份状态。视图随模式卸载，但状态留在 store 里，
 *  切回来时撤销栈与光标原样还原。 */
export function Editor() {
  const ctx = useMode();
  let host: HTMLDivElement | undefined;
  let view: EditorView | undefined;

  const font = new Compartment();
  const deco = new Compartment();
  const vimC = new Compartment();

  const build = (doc: string) =>
    createState(doc, {
      mode: ctx.session.view,
      vimOn: vimMode(),
      font,
      deco,
      vimC,
      onChange: (text) => ctx.patch({ text, dirty: true }),
    });

  onMount(() => {
    if (!host) return;

    const saved = stateFor(ctx.id);
    const restored =
      saved && saved.doc.toString() === ctx.session.text ? saved : build(ctx.session.text);
    view = new EditorView({ parent: host, state: restored });
    registerView(view);

    const scroll = ctx.session.scroll;
    if (scroll > 0) {
      requestAnimationFrame(() => {
        if (view) view.scrollDOM.scrollTop = scroll;
      });
    }

    syncExtensions(() => view, ctx, { font, deco, vimC });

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
      if (!view) return;
      saveState(ctx.id, view.state);
      ctx.patch({ scroll: view.scrollDOM.scrollTop });
      registerView(null);
      view.destroy();
    });
  });

  return (
    <>
      <Show when={ctx.session.view === "wysiwyg"}>
        <Toolbar />
      </Show>
      <div class="editor-host" ref={host} />
    </>
  );
}

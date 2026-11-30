import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, drawSelection, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { bracketMatching } from "@codemirror/language";
import { createEffect, onCleanup, onMount } from "solid-js";
import { liveTheme, markdownHighlight, sourceTheme } from "./cmTheme";
import { livePreview } from "./livePreview";
import { mode, registerView, setText, text } from "../app/store";

export function Editor() {
  let host: HTMLDivElement | undefined;

  onMount(() => {
    if (!host) return;

    const fontComp = new Compartment();
    const decoComp = new Compartment();
    const initialLive = mode() === "live";

    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: text(),
        extensions: [
          history(),
          drawSelection(),
          bracketMatching(),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          markdown({ base: markdownLanguage, codeLanguages: [] }),
          markdownHighlight,
          EditorView.lineWrapping,
          fontComp.of(initialLive ? liveTheme : sourceTheme),
          decoComp.of(initialLive ? livePreview() : []),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) setText(update.state.doc.toString());
          }),
        ],
      }),
    });

    registerView(view);

    createEffect(() => {
      const live = mode() === "live";
      view.dispatch({
        effects: [
          fontComp.reconfigure(live ? liveTheme : sourceTheme),
          decoComp.reconfigure(live ? livePreview() : []),
        ],
      });
    });

    onCleanup(() => {
      registerView(null);
      view.destroy();
    });
  });

  return <div class="editor-host" ref={host} />;
}

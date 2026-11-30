import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, drawSelection, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { bracketMatching } from "@codemirror/language";
import { autocompletion } from "@codemirror/autocomplete";
import { vim } from "@replit/codemirror-vim";
import { createEffect, onCleanup, onMount, untrack } from "solid-js";
import { liveTheme, markdownHighlight, sourceTheme } from "./cmTheme";
import { livePreview } from "./livePreview";
import { wikiCompletions } from "./wikiComplete";
import {
  applyToken,
  dirty,
  mode,
  pendingState,
  registerView,
  setDirty,
  setText,
  text,
  vimMode,
} from "../app/store";

/** Swap the buffer when a file is opened or a mode session is restored.
 *  A restored EditorState keeps its undo stack, so switching modes loses nothing. */
function applyPendingDocument(view: EditorView): void {
  createEffect(() => {
    const token = applyToken();
    untrack(() => {
      if (token === 0) return;
      const intended = dirty();
      const restored = pendingState();
      if (restored) {
        view.setState(restored);
      } else {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text() },
          selection: { anchor: 0 },
        });
      }
      setDirty(intended);
    });
  });
}

export function Editor() {
  let host: HTMLDivElement | undefined;

  onMount(() => {
    if (!host) return;

    const fontComp = new Compartment();
    const decoComp = new Compartment();
    const vimComp = new Compartment();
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
          autocompletion({ override: [wikiCompletions] }),
          EditorView.lineWrapping,
          fontComp.of(initialLive ? liveTheme : sourceTheme),
          decoComp.of(initialLive ? livePreview() : []),
          vimComp.of(vimMode() ? vim() : []),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            setText(update.state.doc.toString());
            setDirty(true);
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

    createEffect(() => {
      const enabled = vimMode();
      view.dispatch({ effects: vimComp.reconfigure(enabled ? vim() : []) });
    });

    applyPendingDocument(view);

    onCleanup(() => {
      registerView(null);
      view.destroy();
    });
  });

  return <div class="editor-host" ref={host} />;
}

import { For, Show, createEffect, createSignal, onCleanup } from "solid-js";
import { text } from "../app/store";
import { renderArticle, type Article } from "./markdown";

/** Debounced so a fast typist does not pay a full re-render per keystroke.
 *  Block-level incremental rendering is tracked in docs/adr/0001. */
const DEBOUNCE_MS = 120;

const EMPTY: Article = { title: "", date: "", tags: [], html: "" };

export function Preview() {
  const [article, setArticle] = createSignal<Article>(EMPTY);

  createEffect(() => {
    const source = text();
    const timer = window.setTimeout(() => setArticle(renderArticle(source)), DEBOUNCE_MS);
    onCleanup(() => window.clearTimeout(timer));
  });

  return (
    <section class="pane pane--preview">
      <div class="pv-head">
        <span class="pv-dot" />
        <span>预览</span>
        <span>hexo-theme · L2</span>
      </div>
      <div class="pv-scroll">
        <article class="pv">
          <header class="pv-meta">
            <div class="pv-date">{article().date}</div>
            <h1>{article().title || "无标题"}</h1>
            <Show when={article().tags.length > 0}>
              <div class="pv-tags">
                <For each={article().tags}>{(tag) => <span>{tag}</span>}</For>
              </div>
            </Show>
          </header>
          <div innerHTML={article().html} />
        </article>
      </div>
    </section>
  );
}

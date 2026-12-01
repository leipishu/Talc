import { For, Show, createEffect, createSignal, onCleanup } from "solid-js";
import { useMode } from "../app/modes/context";
import { t } from "../i18n";
import { renderArticle, type Article } from "./markdown";

/** Debounced so a fast typist does not pay a full re-render per keystroke.
 *  Block-level incremental rendering is tracked in docs/adr/0001. */
const DEBOUNCE_MS = 160;

const EMPTY: Article = { title: "", date: "", tags: [], html: "" };

function useArticle(source: () => string) {
  const [article, setArticle] = createSignal<Article>(EMPTY);
  createEffect(() => {
    const text = source();
    const timer = window.setTimeout(() => setArticle(renderArticle(text)), DEBOUNCE_MS);
    onCleanup(() => window.clearTimeout(timer));
  });
  return article;
}

/** 内置排版预览。只在源码模式下出现：另外两种模式编辑器自己就是渲染结果。 */
export function Preview() {
  const ctx = useMode();
  const article = useArticle(ctx.text);

  return (
    <section class="pane pane--preview">
      <div class="pv-head">
        <span class="pv-dot" />
        <span>{t("preview.title")}</span>
        <span>{t("preview.builtin")}</span>
      </div>

      <div class="pv-scroll">
        <article class="pv">
          <header class="pv-meta">
            <div class="pv-date">{article().date}</div>
            <h1>{article().title || t("preview.untitled")}</h1>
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

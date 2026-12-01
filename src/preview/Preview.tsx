import { For, Show, createEffect, createSignal, onCleanup } from "solid-js";
import { useMode } from "../app/modes/context";
import { t } from "../i18n";
import type { Article } from "./markdown";

/** 渲染器按需加载：markdown-it + highlight.js 加起来四百多 KB，
 *  只在源码模式（也就是要用预览时）才值得下载，不该拖慢启动。 */
type Renderer = typeof import("./markdown");
let renderer: Renderer | null = null;
let loading: Promise<Renderer> | null = null;

function loadRenderer(): Promise<Renderer> {
  if (renderer) return Promise.resolve(renderer);
  loading ??= import("./markdown").then((module) => {
    renderer = module;
    return module;
  });
  return loading;
}

/** Debounced so a fast typist does not pay a full re-render per keystroke.
 *  Block-level incremental rendering is tracked in docs/adr/0001. */
const DEBOUNCE_MS = 200;

const EMPTY: Article = { title: "", date: "", tags: [], html: "" };

function useArticle(source: () => string) {
  const [article, setArticle] = createSignal<Article>(EMPTY);
  /** 上一次真正渲染过的原文：只是光标移动、内容没变时不该重排整篇。 */
  let rendered = "";

  createEffect(() => {
    const text = source();
    if (text === rendered) return;
    const timer = window.setTimeout(() => {
      rendered = text;
      void loadRenderer().then((module) => setArticle(module.renderArticle(text)));
    }, DEBOUNCE_MS);
    onCleanup(() => window.clearTimeout(timer));
  });

  return article;
}

/** 内置排版预览。只在源码模式下出现：另外两种模式编辑器自己就是渲染结果。 */
export function Preview(props: { width: () => number }) {
  const ctx = useMode();
  const article = useArticle(ctx.text);

  return (
    <section class="pane pane--preview" style={{ width: `${props.width()}px` }}>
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

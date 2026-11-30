import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { text, themeCss } from "../app/store";
import { vault } from "../app/vault";
import { renderArticle, type Article } from "./markdown";
import { containerClass } from "./theme";

/** Debounced so a fast typist does not pay a full re-render per keystroke.
 *  Block-level incremental rendering is tracked in docs/adr/0001. */
const DEBOUNCE_MS = 120;

const EMPTY: Article = { title: "", date: "", tags: [], html: "" };

const BASE_CSS = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#fff;color:#1d1d1f;
font:16px/1.75 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
main{max-width:720px;margin:0 auto;padding:40px 24px 96px}
h1{font-size:1.9em;line-height:1.25;margin:0 0 .6em}
h2{font-size:1.35em;margin:1.8em 0 .6em}
h3{font-size:1.12em;margin:1.6em 0 .5em}
p{margin:0 0 1.1em}
a{color:#0a66c2}
pre{background:#f5f5f7;border:1px solid #e5e5e7;border-radius:8px;padding:14px 16px;overflow:auto}
code{font-family:ui-monospace,"Cascadia Mono",Consolas,monospace;font-size:.88em}
:not(pre)>code{background:#f0f0f2;padding:.1em .35em;border-radius:4px}
blockquote{margin:1.3em 0;padding-left:14px;border-left:2px solid #d2d2d7;color:#6e6e73}
img{max-width:100%}
table{border-collapse:collapse;width:100%}
th,td{border-bottom:1px solid #e5e5e7;padding:8px 10px;text-align:left}
.talc-head{margin:0 0 2.2em}
.talc-head time{font-size:.8em;letter-spacing:.02em;color:#86868b}
.talc-tags{display:flex;flex-wrap:wrap;gap:8px;margin-top:.5em}
.talc-tags span{font-size:.78em;color:#86868b}
a[href^="#wikilink:"]{text-decoration-style:dotted}
`;

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function InlinePreview(props: { article: Article }) {
  return (
    <div class="pv-scroll">
      <article class="pv">
        <header class="pv-meta">
          <div class="pv-date">{props.article.date}</div>
          <h1>{props.article.title || "无标题"}</h1>
          <Show when={props.article.tags.length > 0}>
            <div class="pv-tags">
              <For each={props.article.tags}>{(tag) => <span>{tag}</span>}</For>
            </div>
          </Show>
        </header>
        <div innerHTML={props.article.html} />
      </article>
    </div>
  );
}

export function Preview() {
  const [article, setArticle] = createSignal<Article>(EMPTY);

  createEffect(() => {
    const source = text();
    const timer = window.setTimeout(() => setArticle(renderArticle(source)), DEBOUNCE_MS);
    onCleanup(() => window.clearTimeout(timer));
  });

  const hasTheme = () => themeCss().length > 0;

  const header = () => {
    const current = article();
    const tags = current.tags.map((tag) => `<span>#${esc(tag)}</span>`).join("");
    const tagBlock = tags ? `<div class="talc-tags">${tags}</div>` : "";
    return `<header class="talc-head"><time>${esc(current.date)}</time><h1>${esc(
      current.title || "无标题",
    )}</h1>${tagBlock}</header>`;
  };

  const srcdoc = createMemo(() => {
    const site = vault()?.site?.id;
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<style>${BASE_CSS}</style><style>${themeCss()}</style></head>
<body><main class="${containerClass(site)}">${header()}${article().html}</main></body></html>`;
  });

  return (
    <section class="pane pane--preview">
      <div class="pv-head">
        <span class="pv-dot" />
        <span>预览</span>
        <span>{hasTheme() ? "L2 · 主题 CSS" : "L1 · 内置排版"}</span>
      </div>
      <Show when={hasTheme()} fallback={<InlinePreview article={article()} />}>
        <iframe class="pv-frame" title="站点预览" sandbox="allow-same-origin" srcdoc={srcdoc()} />
      </Show>
    </section>
  );
}

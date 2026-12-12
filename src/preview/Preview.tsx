import { For, Show, createEffect, createSignal, onCleanup } from "solid-js";
import type { FeatureMode } from "../app/features";
import { featuresOf } from "../ext/features";
import { hydrateExt } from "../ext/hydrate";
import { t } from "../i18n";
import { IconChevron } from "../ui/icons";
import { hydrateImages } from "./images";
import type { Article } from "./markdown";
import { loadRenderer } from "./renderer";
import { IconButton } from "../ui/kit/core/IconButton";

/** Debounced so a fast typist does not pay a full re-render per keystroke.
 *  160ms 之后再排进空闲时段：整篇 markdown 渲染是几毫秒到几十毫秒的活，
 *  它不该和键盘输入抢同一帧。Block-level incremental rendering is tracked in
 *  docs/adr/0001. */
const DEBOUNCE_MS = 160;

const EMPTY: Article = { title: "", date: "", tags: [], html: "" };

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
};

function whenIdle(run: () => void): void {
  const idle = (window as IdleWindow).requestIdleCallback;
  if (idle) idle(run, { timeout: 500 });
  else window.setTimeout(run, 32);
}

function useArticle(source: () => string, active: () => boolean, mode: () => FeatureMode) {
  const [article, setArticle] = createSignal<Article>(EMPTY);
  /** 上一次真正渲染过的原文：只是光标移动、内容没变时不该重排整篇。 */
  let rendered = "";
  /** 开关变了也要重排：关掉的块在上一版里是普通代码块，不能只补渲染。 */
  let flagsKey = "";

  createEffect(() => {
    const text = source();
    const flags = featuresOf(mode());
    const key = `${flags.math}|${flags.mermaid}|${flags.canvas}`;
    // 收起来的时候不解析：预览是滑出去藏起来的，没必要为看不见的东西跑 markdown。
    // 重新展开时 active 一变，这个 effect 会再跑一次，把期间改过的内容补上。
    if (!active()) return;
    if (text === rendered && key === flagsKey) return;
    const timer = window.setTimeout(() => {
      whenIdle(() => {
        // 等待空闲期间又改了：这一版已经过期，交给下一轮
        if (source() !== text) return;
        rendered = text;
        flagsKey = key;
        void loadRenderer().then((module) => setArticle(module.renderArticle(text, flags)));
      });
    }, DEBOUNCE_MS);
    onCleanup(() => window.clearTimeout(timer));
  });

  return article;
}

/** 内置排版预览。只在源码模式下出现：另外两种模式编辑器自己就是渲染结果。
 *  够宽时并排（给宽度），窄了改放下边（给高度），可以手动收起。
 *  收起不是卸载：它和侧栏一样靠滑 margin 出场，所以展开时能原路滑回来。
 *
 *  `text` 由调用方给：博客传那一栏的文档，笔记传当前标签的正文。 */
/** HTML 换掉之后补渲染公式 / 图表 / 白板。这些渲染器都是按需下载的，
 *  markdown-it 同步渲染只能先留占位块，这里再把占位块换成真内容。
 *  图片顺带挂上失败占位：本地图片可能在预览打开时就已经取不到。 */
function useHydrate(
  html: () => string,
  body: () => HTMLDivElement | undefined,
  mode: () => FeatureMode,
): void {
  createEffect(() => {
    const value = html();
    if (!value) return;
    queueMicrotask(() => {
      const el = body();
      if (!el) return;
      hydrateExt(el, featuresOf(mode()));
      hydrateImages(el);
    });
  });
}

/** --pv-size 给"收起时滑出去多少"用，和真实尺寸永远同源。 */
function panelStyle(size: number, stacked: boolean): Record<string, string> {
  const value = `${size}px`;
  return (
    stacked ? { height: value, "--pv-size": value } : { width: value, "--pv-size": value }
  ) as Record<string, string>;
}

export function Preview(props: {
  text: () => string;
  /** 哪个模式的预览：公式 / 图表 / 白板的开关按模式取 */
  mode: FeatureMode;
  /** 没有 front-matter 时用它当标题（笔记用文件名） */
  title?: string;
  /** 是否显示顶部元信息块。笔记没有 front-matter，标题已经在正文里，不需要再补一个 */
  meta?: boolean;
  open: () => boolean;
  size: () => number;
  stacked: () => boolean;
  onCollapse: () => void;
}) {
  const article = useArticle(props.text, props.open, () => props.mode);
  let body: HTMLDivElement | undefined;

  useHydrate(
    () => article().html,
    () => body,
    () => props.mode,
  );

  return (
    <section
      class="pane pane--preview"
      classList={{ "is-stacked": props.stacked(), "is-off": !props.open() }}
      style={panelStyle(props.size(), props.stacked())}
      aria-hidden={props.open() ? undefined : "true"}
    >
      <div class="pv-head">
        <span class="pv-dot" />
        <span>{t("preview.title")}</span>
        <span>{t("preview.builtin")}</span>
        <IconButton label={t("preview.collapse")} class="pv-collapse" onClick={props.onCollapse}>
          <IconChevron size={11} />
        </IconButton>
      </div>

      <div class="pv-scroll">
        <article class="pv">
          <Show when={props.meta !== false}>
            <header class="pv-meta">
              <div class="pv-date">{article().date}</div>
              <h1>{article().title || props.title || t("preview.untitled")}</h1>
              <Show when={article().tags.length > 0}>
                <div class="pv-tags">
                  <For each={article().tags}>{(tag) => <span>{tag}</span>}</For>
                </div>
              </Show>
            </header>
          </Show>
          <div
            ref={(el) => {
              body = el;
            }}
            innerHTML={article().html}
          />
        </article>
      </div>
    </section>
  );
}

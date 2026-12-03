import { For, Show, createEffect, createSignal, onCleanup } from "solid-js";
import { useMode } from "../app/modes/context";
import { paneText } from "../app/modes/store";
import type { Pane } from "../app/modes/types";
import { t } from "../i18n";
import { IconChevron } from "../ui/icons";
import type { Article } from "./markdown";
import { loadRenderer } from "./renderer";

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

function useArticle(source: () => string, active: () => boolean) {
  const [article, setArticle] = createSignal<Article>(EMPTY);
  /** 上一次真正渲染过的原文：只是光标移动、内容没变时不该重排整篇。 */
  let rendered = "";

  createEffect(() => {
    const text = source();
    // 收起来的时候不解析：预览是滑出去藏起来的，没必要为看不见的东西跑 markdown。
    // 重新展开时 active 一变，这个 effect 会再跑一次，把期间改过的内容补上。
    if (!active()) return;
    if (text === rendered) return;
    const timer = window.setTimeout(() => {
      whenIdle(() => {
        // 等待空闲期间又改了：这一版已经过期，交给下一轮
        if (source() !== text) return;
        rendered = text;
        void loadRenderer().then((module) => setArticle(module.renderArticle(text)));
      });
    }, DEBOUNCE_MS);
    onCleanup(() => window.clearTimeout(timer));
  });

  return article;
}

/** 内置排版预览。只在源码模式下出现：另外两种模式编辑器自己就是渲染结果。
 *  够宽时并排（给宽度），窄了改放下边（给高度），可以手动收起。
 *  收起不是卸载：它和侧栏一样靠滑 margin 出场，所以展开时能原路滑回来。 */
export function Preview(props: {
  pane: Pane;
  open: () => boolean;
  size: () => number;
  stacked: () => boolean;
  onCollapse: () => void;
}) {
  const ctx = useMode();
  // 只预览这一栏自己的文档；不能用 ctx.text()（那是焦点栏的）
  const article = useArticle(() => paneText(ctx.id, props.pane), props.open);
  // --pv-size 给"收起时滑出去多少"用，和真实尺寸永远同源
  const style = () => {
    const size = `${props.size()}px`;
    return (
      props.stacked() ? { height: size, "--pv-size": size } : { width: size, "--pv-size": size }
    ) as Record<string, string>;
  };

  return (
    <section
      class="pane pane--preview"
      classList={{ "is-stacked": props.stacked(), "is-off": !props.open() }}
      style={style()}
      aria-hidden={props.open() ? undefined : "true"}
    >
      <div class="pv-head">
        <span class="pv-dot" />
        <span>{t("preview.title")}</span>
        <span>{t("preview.builtin")}</span>
        <button
          class="icon-btn pv-collapse"
          title={t("preview.collapse")}
          onClick={props.onCollapse}
        >
          <IconChevron size={11} />
        </button>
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

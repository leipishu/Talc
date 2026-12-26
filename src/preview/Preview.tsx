import { For, Show, createEffect, createSignal, onCleanup } from "solid-js";
import type { FeatureMode } from "../app/features";
import { noteEmbedHost } from "../app/embedHost";
import { featuresOf } from "../ext/features";
import { hydrateExt } from "../ext/hydrate";
import { t } from "../i18n";
import { renderLabels } from "../i18n/callouts";
import { openExternal } from "../ipc";
import { IconChevron } from "../ui/icons";
import { hydrateNoteEmbeds } from "./embeds";
import { hydrateImages } from "./images";
import type { Article } from "./markdown";
import type { PreviewBlock } from "./blocks";
import type { EditorView } from "@codemirror/view";
import { applyBlocks, type CachedBlock } from "./incremental";
import { createScrollSync } from "./scrollSync";
import { loadRenderer } from "./renderer";
import { IconButton } from "../ui/kit/core/IconButton";

/** Debounced so a fast typist does not pay a full re-render per keystroke.
 *  160ms 之后再排进空闲时段：整篇 markdown 渲染是几毫秒到几十毫秒的活，
 *  它不该和键盘输入抢同一帧。Block-level incremental rendering is tracked in
 *  docs/adr/0001. */
const DEBOUNCE_MS = 160;

const EMPTY: Article = { title: "", date: "", tags: [], html: "", blocks: [] };

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
};

function whenIdle(run: () => void): void {
  const idle = (window as IdleWindow).requestIdleCallback;
  if (idle) idle(run, { timeout: 500 });
  else window.setTimeout(run, 32);
}

function useArticle(
  source: () => string,
  active: () => boolean,
  mode: () => FeatureMode,
  path: () => string,
) {
  const [article, setArticle] = createSignal<Article>(EMPTY);
  /** 上一次真正渲染过的原文：只是光标移动、内容没变时不该重排整篇。 */
  let rendered = "";
  /** 上一次渲染用的文档路径：同一段正文换了文件，相对图片也要重算。 */
  let renderedPath = "";
  /** 开关变了也要重排：关掉的块在上一版里是普通代码块，不能只补渲染。 */
  let flagsKey = "";

  createEffect(() => {
    const text = source();
    const base = path();
    const flags = featuresOf(mode());
    const key = `${flags.math}|${flags.mermaid}|${flags.canvas}|${flags.github}`;
    // 收起来的时候不解析：预览是滑出去藏起来的，没必要为看不见的东西跑 markdown。
    // 重新展开时 active 一变，这个 effect 会再跑一次，把期间改过的内容补上。
    if (!active()) return;
    if (text === rendered && base === renderedPath && key === flagsKey) return;
    const timer = window.setTimeout(() => {
      whenIdle(() => {
        // 等待空闲期间又改了：这一版已经过期，交给下一轮
        if (source() !== text || path() !== base) return;
        rendered = text;
        renderedPath = base;
        flagsKey = key;
        void loadRenderer().then((module) =>
          setArticle(module.renderArticle(text, flags, base, renderLabels())),
        );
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
/** HTML 换掉之后补渲染公式 / 图表 / 白板 / 笔记嵌入 / 图片。
 *
 *  这些都是"同步渲染等不了"的东西：三个渲染器按需下载，笔记嵌入要读磁盘，
 *  图片可能在挂上 DOM 之前就已经 404。所以 markdown-it 只留占位，这里按
 *  依赖顺序补：先展开嵌入（里面可能还有公式与图片），再统一补后面两样。 */
function useHydrate(
  html: () => string,
  body: () => HTMLDivElement | undefined,
  mode: () => FeatureMode,
  path: () => string,
): void {
  createEffect(() => {
    const value = html();
    if (!value) return;
    queueMicrotask(() => {
      const el = body();
      if (!el) return;
      void hydrateNoteEmbeds(el, path()).then(() => {
        hydrateExt(el, featuresOf(mode()));
        hydrateImages(el, path());
      });
    });
  });
}

/** 块级增量渲染 + 编辑器/预览双向滚动同步。
 *  块内容不变就复用原 DOM 节点；路径或视图变化时重新挂编辑器滚动监听。 */
function useBlockRender(args: {
  article: () => Article;
  body: () => HTMLDivElement | undefined;
  view: () => EditorView | null;
  path: () => string;
}) {
  let scroller: HTMLDivElement | undefined;
  let cache: CachedBlock[] = [];
  const sync = createScrollSync({
    scroller: () => scroller,
    blocks: () => cache,
    view: args.view,
  });

  createEffect(() => {
    const blocks: readonly PreviewBlock[] = args.article().blocks;
    const el = args.body();
    if (!el) return;
    cache = applyBlocks(el, blocks, cache);
    sync.setEntries(cache);
  });
  createEffect(() => {
    args.path();
    sync.setView(args.view());
  });
  onCleanup(() => sync.dispose());

  return {
    bindScroll: (el: HTMLDivElement): void => {
      scroller = el;
    },
    onScroll: (): void => sync.onPreviewScroll(),
  };
}

/** 预览里每条脚注最近一次被点击的引用元素 id：从底部编号点回去时优先回到那一处。 */
const lastFootnoteRefs = new WeakMap<Element, Map<string, string>>();

function rememberFootnoteRef(root: Element | null, number: string, id: string): void {
  if (!root || !id) return;
  let map = lastFootnoteRefs.get(root);
  if (!map) {
    map = new Map();
    lastFootnoteRefs.set(root, map);
  }
  map.set(number, id);
}

function footnoteTarget(href: string, root: Element | null): HTMLElement | null {
  const back = href.startsWith("#fnref-");
  const number = href.slice(back ? 7 : 4);
  const remembered = back && root ? lastFootnoteRefs.get(root)?.get(number) : undefined;
  const id = remembered ?? href.slice(1);
  return root?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`) ?? null;
}

/** 预览正文里的链接：双链交给笔记导航，外链交给系统浏览器。
 *  笔记嵌入的标题也走这条路（它的 `data-note-embed` 卡片自己带处理器，
 *  这里只兜住顶层正文里的 `[[链接]]`）。 */
function followLink(event: MouseEvent, mode: FeatureMode, path: () => string): void {
  const anchor = (event.target as HTMLElement | null)?.closest("a");
  if (!anchor) return;
  const href = anchor.getAttribute("href") ?? "";
  const root = anchor.closest(".pv");

  if (href.startsWith("#wikilink:")) {
    if (mode !== "notes") return;
    event.preventDefault();
    noteEmbedHost()?.openWiki(path(), decode(href.slice("#wikilink:".length)));
    return;
  }
  // 脚注引用 ↔ 文末定义：WebView 里直接改 hash 不会滚动预览容器，这里自己定位。
  if (href.startsWith("#fn-") || href.startsWith("#fnref-")) {
    if (href.startsWith("#fn-")) rememberFootnoteRef(root, href.slice(4), anchor.id);
    const target = footnoteTarget(href, root);
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ block: "center" });
    return;
  }
  if (/^https?:/i.test(href)) {
    // 普通左键由全局链接守卫吃掉；这里只处理修饰键，保持编辑区口径一致
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    void openExternal(href).catch(() => window.open(href, "_blank", "noopener"));
  }
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** --pv-size 给"收起时滑出去多少"用，和真实尺寸永远同源。 */
function panelStyle(size: number, stacked: boolean): Record<string, string> {
  const value = `${size}px`;
  return (
    stacked ? { height: value, "--pv-size": value } : { width: value, "--pv-size": value }
  ) as Record<string, string>;
}

function PreviewMeta(props: { article: Article; title?: string; show: boolean }) {
  return (
    <Show when={props.show}>
      <header class="pv-meta">
        <div class="pv-date">{props.article.date}</div>
        <h1>{props.article.title || props.title || t("preview.untitled")}</h1>
        <Show when={props.article.tags.length > 0}>
          <div class="pv-tags">
            <For each={props.article.tags}>{(tag) => <span>{tag}</span>}</For>
          </div>
        </Show>
      </header>
    </Show>
  );
}

export function Preview(props: {
  text: () => string;
  /** 哪个模式的预览：公式 / 图表 / 白板的开关按模式取 */
  mode: FeatureMode;
  /** 没有 front-matter 时用它当标题（笔记用文件名） */
  title?: string;
  /** 正文所属笔记的路径：`![[…]]` 与双链的相对解析靠它。博客没有 */
  path?: () => string;
  /** 是否显示顶部元信息块。笔记没有 front-matter，标题已经在正文里，不需要再补一个 */
  meta?: boolean;
  open: () => boolean;
  size: () => number;
  stacked: () => boolean;
  onCollapse: () => void;
  /** 这一栏的编辑器视图：滚动同步用；不传则只做块级增量渲染 */
  view?: () => EditorView | null;
}) {
  const article = useArticle(
    props.text,
    props.open,
    () => props.mode,
    () => props.path?.() ?? "",
  );
  const [bodyEl, setBodyEl] = createSignal<HTMLDivElement>();
  const block = useBlockRender({
    article,
    body: bodyEl,
    view: () => props.view?.() ?? null,
    path: () => props.path?.() ?? "",
  });

  useHydrate(
    () => article().html,
    bodyEl,
    () => props.mode,
    () => props.path?.() ?? "",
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

      <div class="pv-scroll" ref={block.bindScroll} onScroll={() => block.onScroll()}>
        <article class="pv">
          <PreviewMeta article={article()} title={props.title} show={props.meta !== false} />
          <div
            ref={setBodyEl}
            onClick={(event) => followLink(event, props.mode, () => props.path?.() ?? "")}
          />
        </article>
      </div>
    </section>
  );
}

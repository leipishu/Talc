import {
  EMBED_MAX_DEPTH,
  noteEmbedHost,
  type NoteEmbedAsk,
  type NoteEmbedHost,
  type NoteEmbedResult,
} from "../app/embedHost";
import { chevron, embedKeyOf, isFolded, toggleFolded } from "../app/embedFold";
import { t } from "../i18n";
import { openExternal } from "../ipc";
import { hydrateImages } from "./images";

/** 笔记嵌入的补渲染。
 *
 *  markdown-it 是同步渲染，读不到别的笔记；所以内联规则只吐一个占位元素，
 *  等 DOM 挂上之后由这里换成真内容。编辑器里的嵌入 widget 也走同一个函数：
 *  同一个 `![[…]]` 在预览与正文里长得一样，改一处不会只改一半。
 *
 *  占位元素的结构（预览、编辑器、悬停浮窗一致）：
 *    span.pv.pv-embed[data-note-embed][data-note-sub][data-note-alias]
 *      span.pv-embed__title
 *        button.pv-embed__fold   折叠（悬停浮窗里没有）
 *        span.pv-embed__name     标题（可点，打开原笔记）
 *      span.pv-embed__content    正文
 */

const TITLE = ".pv-embed__title";
const NAME = ".pv-embed__name";
const CONTENT = ".pv-embed__content";
const FOLD = ".pv-embed__fold";
const WIKI_PREFIX = "#wikilink:";

interface Parts {
  name: HTMLElement;
  content: HTMLElement;
  fold: HTMLElement | null;
}

/** 取卡片的三个部件。缺了就补：占位元素由 markdown-it 的字符串产出，
 *  编辑器与浮窗由 `buildEmbedCard` 产出，两条来源必须能走同一个填充函数。 */
function parts(card: HTMLElement): Parts {
  let title = card.querySelector<HTMLElement>(TITLE);
  if (!title) {
    title = document.createElement("span");
    title.className = "pv-embed__title";
    card.prepend(title);
  }
  let name = title.querySelector<HTMLElement>(NAME);
  if (!name) {
    name = document.createElement("span");
    name.className = "pv-embed__name";
    title.append(name);
  }
  let content = card.querySelector<HTMLElement>(CONTENT);
  if (!content) {
    content = document.createElement("span");
    content.className = "pv-embed__content";
    card.append(content);
  }
  return { name, content, fold: card.querySelector<HTMLElement>(FOLD) };
}

/** 造一张空卡。编辑器 widget 与源码模式浮窗都用它，结构只在这里写一次
 *  （markdown-it 那边只能出字符串，见 `markdown.ts` 的 `talc_note_embed` 规则）。 */
export function buildEmbedCard(options: { fold?: boolean } = {}): HTMLElement {
  const card = document.createElement("span");
  card.className = "pv pv-embed";

  const title = document.createElement("span");
  title.className = "pv-embed__title";
  if (options.fold !== false) {
    const fold = document.createElement("button");
    fold.type = "button";
    fold.className = "pv-embed__fold ui-hit ui-btn is-bare is-neutral is-sm";
    fold.innerHTML = chevron(false);
    title.append(fold);
  }
  const name = document.createElement("span");
  name.className = "pv-embed__name";
  title.append(name);

  const content = document.createElement("span");
  content.className = "pv-embed__content";
  card.append(title, content);
  return card;
}

/** 标题的兜底写法：目标 + 小节。真正的标题要等笔记读回来（取 front-matter 的 title）。 */
export function embedTitle(ref: {
  target: string;
  heading: string | null;
  alias: string | null;
}): string {
  const base = ref.alias || ref.target || t("embed.thisNote");
  return ref.heading ? `${base} › ${ref.heading}` : base;
}

function miss(card: HTMLElement, content: HTMLElement, why: string): void {
  card.classList.add("is-missing");
  content.textContent = why;
}

function reasonText(
  result: Extract<NoteEmbedResult, { ok: false }>,
  ask: NoteEmbedAsk,
  fallback: string,
): string {
  switch (result.reason) {
    case "missing":
      return t("embed.missing", { target: ask.target || fallback });
    case "section":
      return t("embed.section", { target: ask.heading ?? ask.block ?? "" });
    case "cycle":
      return t("embed.cycle", { target: result.title });
    case "deep":
      return t("embed.deep", { target: result.title });
    case "unreadable":
      return t("embed.unreadable", { target: result.title });
    default:
      return t("embed.noHost");
  }
}

/** 标题点一下就打开原笔记（带小节时滚到那一节）。 */
function wireTitle(name: HTMLElement, ask: NoteEmbedAsk, host: NoteEmbedHost): void {
  name.classList.add("is-link");
  name.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    host.openRef({ from: ask.from, target: ask.target, heading: ask.heading });
  });
}

/** 嵌进来的正文里的链接：双链走笔记导航，外链交给系统浏览器。
 *  不拦的话 WebView 会就地跳走——编辑器还在，正文没了。 */
function wireLinks(root: HTMLElement, from: string, host: NoteEmbedHost): void {
  root.addEventListener("click", (event) => {
    const anchor = (event.target as HTMLElement | null)?.closest("a");
    if (!anchor) return;
    const href = anchor.getAttribute("href") ?? "";
    if (href.startsWith(WIKI_PREFIX)) {
      event.preventDefault();
      event.stopPropagation();
      host.openWiki(from, decode(href.slice(WIKI_PREFIX.length)));
      return;
    }
    if (/^https?:/i.test(href)) {
      // 与全局链接守卫一致：文档里的外链用 Ctrl/Cmd+左键打开
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      void openExternal(href).catch(() => window.open(href, "_blank", "noopener"));
    }
  });
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** 折叠：状态记在 `app/embedFold`，按语法取键，重建装饰也认同一张卡。
 *  编辑器里高度会变，所以要回一句 `onMeasure`。 */
function wireFold(card: HTMLElement, fold: HTMLElement, key: string, onMeasure?: () => void): void {
  const apply = (folded: boolean): void => {
    card.classList.toggle("is-folded", folded);
    fold.setAttribute("aria-expanded", String(!folded));
    fold.setAttribute("aria-label", folded ? t("embed.unfold") : t("embed.fold"));
    // 换字形而不是转 CSS：按钮的样式全部来自 kit，这里不额外加规则
    fold.innerHTML = chevron(folded);
  };
  apply(isFolded(key));
  fold.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    apply(toggleFolded(key));
    onMeasure?.();
  });
}

/** 把一张占位卡填成真内容。失败也留在原位，写清楚为什么。 */
export async function fillNoteEmbed(
  card: HTMLElement,
  ask: NoteEmbedAsk,
  onMeasure?: () => void,
): Promise<void> {
  const { name, content, fold } = parts(card);
  const fallback = embedTitle(ask);
  name.textContent = fallback;

  if (fold)
    wireFold(card, fold, embedKeyOf(ask.from, ask.target, ask.heading, ask.block), onMeasure);

  const host = noteEmbedHost();
  if (!host) {
    miss(card, content, t("embed.noHost"));
    return;
  }
  if (ask.depth > EMBED_MAX_DEPTH) {
    miss(card, content, t("embed.deep", { target: fallback }));
    return;
  }

  let result: NoteEmbedResult;
  try {
    result = await host.load(ask);
  } catch {
    miss(card, content, t("embed.unreadable", { target: fallback }));
    return;
  }
  if (!result.ok) {
    miss(card, content, reasonText(result, ask, fallback));
    return;
  }

  card.classList.remove("is-missing");
  name.textContent = result.title;
  content.innerHTML = result.html;
  // 嵌入的正文里可能还有图片：按被嵌笔记自己的路径解析相对地址
  hydrateImages(content, result.path);
  wireTitle(name, ask, host);
  wireLinks(content, result.path, host);
  // 嵌进来的笔记里可能还有嵌入：一路展开到层数上限
  await hydrateNoteEmbeds(content, result.path, ask.depth + 1, [...ask.stack, result.key]);
}

/** 没有宿主（博客 / 简单模式）时把占位还原成源码：
 *  `![[某篇笔记]]` 在那些模式里就是一段普通文字，不该留一张空卡。 */
function syntaxOf(card: HTMLElement): string {
  const target = card.dataset.noteEmbed ?? "";
  const sub = card.dataset.noteSub ?? "";
  const alias = card.dataset.noteAlias ?? "";
  return `![[${target}${sub ? `#${sub}` : ""}${alias ? `|${alias}` : ""}]]`;
}

/** 把 `root` 里所有未处理的 `![[…]]` 占位换成内容。 */
export async function hydrateNoteEmbeds(
  root: ParentNode,
  from: string,
  depth = 0,
  stack: string[] = [],
): Promise<void> {
  const cards = [...root.querySelectorAll<HTMLElement>("[data-note-embed]")].filter(
    (card) => card.dataset.embedDone !== "1",
  );
  if (cards.length === 0) return;

  await Promise.all(
    cards.map((card) => {
      card.dataset.embedDone = "1";
      if (!noteEmbedHost()) {
        card.replaceWith(document.createTextNode(syntaxOf(card)));
        return Promise.resolve();
      }
      const sub = card.dataset.noteSub ?? "";
      const block = sub.startsWith("^") ? sub.slice(1).trim() || null : null;
      return fillNoteEmbed(card, {
        from,
        target: card.dataset.noteEmbed ?? "",
        heading: sub && !block ? sub : null,
        block,
        alias: card.dataset.noteAlias || null,
        depth,
        stack,
      });
    }),
  );
}

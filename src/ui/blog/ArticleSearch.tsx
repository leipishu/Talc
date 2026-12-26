import { For, Show, createEffect, createSignal, on, onMount } from "solid-js";
import { EditorView } from "@codemirror/view";
import { openFolder, readInto } from "../../app/document";
import { currentMode } from "../../app/modes";
import { useMode } from "../../app/modes/context";
import { activeView, focusPane, paneTab, sessions } from "../../app/modes/store";
import { relativeTo } from "../../app/paths";
import { searchFocus } from "../../app/searchFocus";
import { silentJump } from "../../editor/silent";
import { t } from "../../i18n";
import type { ArticleHit } from "../../ipc";
import { IconSearch } from "../icons";
import { markParts, plainTerms } from "./snippet";
import { useArticleSearch } from "./useArticleSearch";
import { Button } from "../kit/core/Button";
import { isImeKey } from "../../app/ime";

type Search = ReturnType<typeof useArticleSearch>;

/** 路径比较只认完整的仓库内相对路径：`index.md` 不能误命中 `en/index.md`。 */
function isTarget(root: string | null, path: string | null | undefined, relative: string): boolean {
  if (!root || !path) return false;
  return relativeTo(root, path) === relative.replace(/\\/g, "/");
}

/** 焦点栏里那一篇。跳转前要靠它确认"编辑器装的确实是这篇"。 */
function focusedTab() {
  const id = currentMode();
  if (!id) return undefined;
  const tabId = paneTab(id, focusPane(id));
  return sessions[id].tabs.find((item) => item.id === tabId);
}

/** 打开文章并把光标送到命中行。
 *
 *  编辑器换文档与这次点击不在同一个微任务里，所以这里等到视图真的装着那一篇
 *  （标签路径对得上、正文长度对得上）再跳；等不到就静默放弃——跳转失败不该
 *  影响"打开"这件事。 */
function openHit(hit: ArticleHit): void {
  void readInto(hit.path);
  if (hit.line <= 0) return;

  let tries = 0;
  const tick = (): void => {
    const view = activeView();
    const tab = focusedTab();
    const id = currentMode();
    const root = id ? sessions[id].root : null;
    if (
      view &&
      tab &&
      isTarget(root, tab.path, hit.path) &&
      tab.text.length === view.state.doc.length &&
      hit.line <= view.state.doc.lines
    ) {
      const target = view.state.doc.line(hit.line);
      view.dispatch({
        selection: { anchor: target.from },
        effects: EditorView.scrollIntoView(target.from, { y: "center" }),
        annotations: silentJump.of(true),
      });
      view.focus();
      return;
    }
    if (++tries > 20) return;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** 输入框与统计行。焦点由外层持有：Ctrl+K 送进来的焦点要落在同一个 input 上。 */
function SearchHead(props: {
  search: Search;
  bind: (element: HTMLInputElement) => void;
  onKeyDown: (event: KeyboardEvent) => void;
}) {
  return (
    <>
      <div class="bsearch__head">
        <IconSearch size={12} />
        <input
          ref={props.bind}
          class="bsearch__input"
          placeholder={t("blog.search.placeholder")}
          spellcheck={false}
          value={props.search.query()}
          onInput={(event) => {
            props.search.setQuery(event.currentTarget.value);
            props.search.push(event.currentTarget.value);
          }}
          onKeyDown={(event) => props.onKeyDown(event)}
        />
      </div>

      <div class="bsearch__meta">
        <Show
          when={props.search.debounced().trim()}
          fallback={<span class="bsearch__hint">{t("blog.search.syntax")}</span>}
        >
          <span>
            {t("blog.search.summary", {
              total: props.search.result().total,
              scanned: props.search.result().scanned,
            })}
          </span>
          <Show when={props.search.result().truncated}>
            <span class="bsearch__more">{t("blog.search.truncated")}</span>
          </Show>
        </Show>
      </div>
    </>
  );
}

/** 一行命中：标题与日期一行，片段一行。片段里的词跟着查询高亮。 */
function HitRow(props: {
  hit: ArticleHit;
  active: boolean;
  terms: string[];
  onHover: () => void;
  onPick: () => void;
}) {
  return (
    <button
      class="bsearch__hit"
      classList={{ "is-on": props.active }}
      title={props.hit.path}
      onMouseEnter={props.onHover}
      onClick={props.onPick}
    >
      <span class="bsearch__row">
        <span class="bsearch__title">{props.hit.title}</span>
        <Show when={props.hit.draft}>
          <span class="bsearch__tag">{t("blog.search.draft")}</span>
        </Show>
        {/* 页面与仓库文档通常没有日期，那个位置让给"它是什么"更有用 */}
        <Show
          when={props.hit.kind !== "post"}
          fallback={<span class="bsearch__date">{props.hit.date.slice(0, 10)}</span>}
        >
          <span class="bsearch__tag">
            {props.hit.kind === "page" ? t("article.pages") : t("article.repoFiles")}
          </span>
        </Show>
      </span>

      <span class="bsearch__snippet">
        <Show when={props.hit.line > 0}>
          <span class="bsearch__line">{props.hit.line}</span>
        </Show>
        <For each={markParts(props.hit.snippet, props.terms)}>
          {(part) => (
            <Show when={part.hit} fallback={<>{part.text}</>}>
              <mark class="bsearch__mark">{part.text}</mark>
            </Show>
          )}
        </For>
      </span>
    </button>
  );
}

/** 结果列表：一行一条，当前项跟随键盘。 */
function HitList(props: { search: Search; active: number; onActive: (index: number) => void }) {
  const hits = () => props.search.result().hits;
  const terms = () => plainTerms(props.search.debounced());

  return (
    <div class="bsearch__list">
      <For each={hits()}>
        {(hit, index) => (
          <HitRow
            hit={hit}
            terms={terms()}
            active={index() === props.active}
            onHover={() => props.onActive(index())}
            onPick={() => openHit(hit)}
          />
        )}
      </For>

      <Show when={props.search.debounced().trim() && hits().length === 0}>
        <p class="empty-state">{t("blog.search.empty")}</p>
      </Show>
    </div>
  );
}

/** 博客搜索：标题、正文、标签，以及 front-matter 的任意字段。
 *
 *  与笔记的搜索面板同一个骨架（输入 → 统计 → 结果列表），多出来的是博客特有的
 *  那一层：`date:2026`、`draft:true`、`kind:page` 直接当查询词写，结果里带日期、
 *  草稿标记与命中行号。解析与扫描都在 Rust（`talc-site::search_articles`）。 */
export function ArticleSearch() {
  const ctx = useMode();
  const search = useArticleSearch(() => ctx.session.root);
  const [active, setActive] = createSignal(0);
  let input: HTMLInputElement | undefined;

  // 查询变了就把选中项收回第一条，否则回车会打开上一次的第 N 条
  createEffect(on(search.result, () => setActive(0)));

  // 从键盘层（Ctrl+K）进来的焦点；面板本来就挂着时也要能再收一次
  createEffect(() => {
    if (searchFocus() === 0) return;
    input?.focus();
    input?.select();
  });

  // 点图标进来就该能直接打字，不必再点一次输入框
  onMount(() => input?.focus());

  const onKeyDown = (event: KeyboardEvent): void => {
    if (isImeKey(event)) return;
    const count = search.result().hits.length;
    if (event.key === "ArrowDown" && count > 0) {
      event.preventDefault();
      setActive((active() + 1) % count);
    } else if (event.key === "ArrowUp" && count > 0) {
      event.preventDefault();
      setActive((active() - 1 + count) % count);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const hit = search.result().hits[active()];
      if (hit) openHit(hit);
    }
  };

  return (
    <Show
      when={ctx.session.root}
      fallback={
        <div class="empty-state empty-state--panel">
          <p>{t("article.noRepo")}</p>
          <Button size="sm" onClick={() => void openFolder()}>
            {t("article.openFolder")}
          </Button>
        </div>
      }
    >
      <div class="bsearch">
        <SearchHead search={search} bind={(element) => (input = element)} onKeyDown={onKeyDown} />
        <HitList search={search} active={active()} onActive={setActive} />
      </div>
    </Show>
  );
}

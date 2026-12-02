import { For, Show, createResource, createSignal } from "solid-js";
import { readInto } from "../app/document";
import { revealLine } from "../app/modes/scroll";
import { useMode } from "../app/modes/context";
import { t } from "../i18n";
import { isDesktop, searchText, type Hit } from "../ipc";

/** 输入停下来再查，别每敲一个字就扫一遍仓库。 */
const DEBOUNCE_MS = 180;

function useHits(root: () => string | null) {
  const [debounced, setDebounced] = createSignal("");
  let timer: number | undefined;

  const push = (value: string) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => setDebounced(value), DEBOUNCE_MS);
  };

  const [hits] = createResource(
    () => [root(), debounced()] as const,
    async ([base, needle]) => {
      if (!isDesktop || !base || needle.trim().length === 0) return [];
      try {
        return await searchText(base, needle, 80);
      } catch {
        return [];
      }
    },
  );

  return { hits, push };
}

export function SearchPanel() {
  const ctx = useMode();
  const [query, setQuery] = createSignal("");
  const { hits, push } = useHits(() => ctx.session.root);

  const open = (hit: Hit) => {
    const root = ctx.session.root;
    if (!root) return;
    const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
    void readInto(`${root}${separator}${hit.path}`).then(() => {
      requestAnimationFrame(() => revealLine(hit.line));
    });
  };

  const fileName = (path: string) => path.split("/").pop() ?? path;

  return (
    <div class="search">
      <input
        class="search__input"
        placeholder={t("search.placeholder")}
        autofocus
        value={query()}
        onInput={(event) => {
          setQuery(event.currentTarget.value);
          push(event.currentTarget.value);
        }}
      />

      <Show
        when={(hits() ?? []).length > 0}
        fallback={
          <p class="bl-empty">
            {query().trim()
              ? t("search.empty")
              : ctx.session.root
                ? t("search.hint")
                : t("search.noFolder")}
          </p>
        }
      >
        <div class="search__count">{t("search.hits", { count: (hits() ?? []).length })}</div>
        <For each={hits()}>
          {(hit) => (
            <button
              class="search__item"
              onClick={() => open(hit)}
              title={`${hit.path}:${hit.line}`}
            >
              <span class="search__head">
                <span class="search__name">{fileName(hit.path)}</span>
                <span class="search__line">{hit.line}</span>
              </span>
              <span class="search__text">{hit.text}</span>
            </button>
          )}
        </For>
      </Show>
    </div>
  );
}

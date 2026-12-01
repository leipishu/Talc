import { For, Show, createSignal } from "solid-js";
import { t } from "../i18n";
import { readInto } from "../app/document";
import { useMode } from "../app/modes/context";
import { vault } from "../app/vault";
import type { VaultNode } from "../ipc";

export function SearchPanel() {
  const ctx = useMode();
  const [query, setQuery] = createSignal("");

  const results = () => {
    const needle = query().trim().toLowerCase();
    if (!needle) return [];
    return (vault()?.nodes ?? [])
      .filter((node) => node.kind === "file" && node.name.toLowerCase().includes(needle))
      .slice(0, 60);
  };

  const open = (node: VaultNode) => void readInto(node.path);

  return (
    <div class="search">
      <input
        class="search__input"
        placeholder={t("search.placeholder")}
        autofocus
        value={query()}
        onInput={(event) => setQuery(event.currentTarget.value)}
      />
      <Show
        when={results().length > 0}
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
        <For each={results()}>
          {(node) => (
            <button class="search__item" onClick={() => open(node)} title={node.path}>
              <span class="search__name">{node.name}</span>
              <span class="search__path">
                {node.path.replace(/\\/g, "/").split("/").slice(-2, -1)[0]}
              </span>
            </button>
          )}
        </For>
      </Show>
    </div>
  );
}

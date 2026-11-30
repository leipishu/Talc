import { For, Show, createSignal } from "solid-js";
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
        placeholder="按文件名搜索"
        autofocus
        value={query()}
        onInput={(event) => setQuery(event.currentTarget.value)}
      />
      <Show
        when={results().length > 0}
        fallback={
          <p class="bl-empty">
            {query().trim()
              ? "没有匹配的文件。"
              : ctx.session.root
                ? "输入文件名开始搜索。"
                : "先打开一个文件夹。"}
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

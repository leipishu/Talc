import { For, Show, createSignal } from "solid-js";
import { loadDocument, showToast } from "../app/store";
import { vault } from "../app/vault";
import { readDocument, type VaultNode } from "../ipc";

async function open(node: VaultNode): Promise<void> {
  if (!node.path) return;
  try {
    loadDocument(node.path, await readDocument(node.path));
  } catch (error) {
    showToast(`打开失败：${(error as { code?: string }).code ?? "unknown"}`);
  }
}

export function SearchPanel() {
  const [query, setQuery] = createSignal("");

  const results = () => {
    const needle = query().trim().toLowerCase();
    if (!needle) return [];
    return (vault()?.nodes ?? [])
      .filter((node) => node.kind === "file" && node.name.toLowerCase().includes(needle))
      .slice(0, 60);
  };

  return (
    <div class="search">
      <input
        class="search__input"
        placeholder="按文件名搜索"
        value={query()}
        onInput={(event) => setQuery(event.currentTarget.value)}
      />
      <Show
        when={results().length > 0}
        fallback={
          <p class="bl-empty">{query().trim() ? "没有匹配的文件。" : "输入文件名开始搜索。"}</p>
        }
      >
        <For each={results()}>
          {(node) => (
            <button class="search__item" onClick={() => void open(node)} title={node.path}>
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

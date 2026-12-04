import { For, Show, createMemo } from "solid-js";
import { t } from "../../i18n";
import type { BacklinkRef, LinkInfo } from "../../ipc/notes";
import * as api from "../index/api";
import { useIndexData } from "../index/resource";
import { openPath } from "../links/open";
import { activeTab } from "../store/tabs";

const EMPTY: LinkInfo = { backlinks: [], outgoing: [] };

/** 反链：按来源文件分组，显示上下文行。点击跳到对应行。 */
export function BacklinksPane() {
  const path = () => activeTab()?.path ?? null;
  const info = useIndexData(
    () => path(),
    (root, value) => api.links(root, value),
    EMPTY,
  );

  const groups = createMemo(() => {
    const map = new Map<string, BacklinkRef[]>();
    for (const item of info().backlinks) {
      const bucket = map.get(item.path);
      if (bucket) bucket.push(item);
      else map.set(item.path, [item]);
    }
    return [...map.entries()];
  });

  const total = createMemo(() => info().backlinks.length);

  return (
    <div class="npane">
      <Show when={path()} fallback={<p class="npane__empty">{t("notes.aside.noNote")}</p>}>
        <p class="npane__lead">{t("notes.backlinks.lead", { count: total() })}</p>

        <Show
          when={groups().length > 0}
          fallback={<p class="npane__empty">{t("notes.backlinks.empty")}</p>}
        >
          <For each={groups()}>
            {([source, items]) => (
              <section class="nlink">
                <header class="nlink__head" title={source}>
                  <span class="nlink__name">{items[0]?.path.split("/").pop() ?? source}</span>
                  <span class="nlink__count">{items.length}</span>
                </header>
                <For each={items}>
                  {(item) => (
                    <button class="nlink__hit" onClick={() => void openPath(item.path, item.line)}>
                      <span class="nlink__line">{item.line}</span>
                      <span class="nlink__text">{item.text}</span>
                    </button>
                  )}
                </For>
              </section>
            )}
          </For>
        </Show>
      </Show>
    </div>
  );
}

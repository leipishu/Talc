import { For, Show, createMemo } from "solid-js";
import { t } from "../../i18n";
import type { LinkInfo } from "../../ipc/notes";
import * as api from "../index/api";
import { useIndexData } from "../index/resource";
import { createFromLink, openPath } from "../links/open";
import { activeTab } from "../store/tabs";

const EMPTY: LinkInfo = { backlinks: [], outgoing: [] };

/** 出链：当前笔记指向了谁。未解析的项点一下就是"创建同名笔记"。 */
export function OutgoingPane() {
  const path = () => activeTab()?.path ?? null;
  const info = useIndexData(
    () => path(),
    (root, value) => api.links(root, value),
    EMPTY,
  );
  const total = createMemo(() => info().outgoing.length);

  return (
    <div class="npane">
      <Show when={path()} fallback={<p class="npane__empty">{t("notes.aside.noNote")}</p>}>
        <p class="npane__lead">{t("notes.outgoing.lead", { count: total() })}</p>

        <Show when={total() > 0} fallback={<p class="npane__empty">{t("notes.outgoing.empty")}</p>}>
          <For each={info().outgoing}>
            {(item) => (
              <button
                class="nlink__hit"
                classList={{ "is-missing": item.resolved === null }}
                title={item.resolved ?? t("notes.link.unresolved")}
                onClick={() => {
                  if (item.resolved) void openPath(item.resolved, item.line);
                  else void createFromLink(item.target.split("#")[0].trim(), path() ?? undefined);
                }}
              >
                <span class="nlink__line">{item.line}</span>
                <span class="nlink__text">{item.target || item.text}</span>
                <Show when={item.embed}>
                  <span class="nlink__badge">{t("notes.outgoing.embed")}</span>
                </Show>
              </button>
            )}
          </For>
        </Show>
      </Show>
    </div>
  );
}

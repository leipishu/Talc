import { For, Show } from "solid-js";
import { t } from "../../i18n";
import type { Heading } from "../../ipc/notes";
import * as api from "../index/api";
import { useIndexData } from "../index/resource";
import { revealLine } from "../links/open";
import { activeTab } from "../store/tabs";

const EMPTY: Heading[] = [];

/** 大纲：标题层级来自索引，和编辑器里看到的完全一致（围栏与缩进代码不算标题）。 */
export function OutlinePane() {
  const path = () => activeTab()?.path ?? null;
  const headings = useIndexData(
    () => path(),
    (root, value) => api.headings(root, value),
    EMPTY,
  );

  return (
    <div class="npane">
      <Show when={path()} fallback={<p class="npane__empty">{t("notes.aside.noNote")}</p>}>
        <Show
          when={headings().length > 0}
          fallback={<p class="npane__empty">{t("notes.outline.empty")}</p>}
        >
          <For each={headings()}>
            {(heading) => (
              <button
                class="noutline__row"
                style={{ "padding-left": `${10 + (heading.level - 1) * 12}px` }}
                onClick={() => revealLine(heading.line)}
              >
                {heading.text}
              </button>
            )}
          </For>
        </Show>
      </Show>
    </div>
  );
}

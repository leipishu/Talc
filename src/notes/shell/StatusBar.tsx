import { Show, createDeferred, createMemo } from "solid-js";
import { countWords } from "../../app/text";
import { t } from "../../i18n";
import type { LinkInfo } from "../../ipc/notes";
import { showAside } from "../aside/Aside";
import * as api from "../index/api";
import { useIndexData } from "../index/resource";
import { indexStatus } from "../index/state";
import { cursor, noteCount, saving } from "../store/status";
import { activeTab } from "../store/tabs";
import { workspace } from "../store/workspace";

const EMPTY: LinkInfo = { backlinks: [], outgoing: [] };

/** 状态栏只读会话的少量派生值。正文用 `createDeferred` 延后一拍：
 *  输入时状态栏晚 100ms 更新，用户看不出来，但省掉了每键一次全文计数。 */
export function StatusBar() {
  const text = createMemo(() => activeTab()?.text ?? "");
  const deferred = createDeferred(text);
  const words = createMemo(() => countWords(deferred()));
  const chars = createMemo(() => deferred().length);

  const path = () => activeTab()?.path ?? null;
  const links = useIndexData(
    () => path(),
    (root, value) => api.links(root, value),
    EMPTY,
  );

  const saveLabel = (): string => {
    if (saving()) return t("notes.status.saving");
    return activeTab()?.dirty ? t("notes.status.unsaved") : t("notes.status.saved");
  };

  const indexLabel = (): string => {
    const status = indexStatus();
    if (!status || status.state !== "ready") return t("notes.status.indexIdle");
    return t("notes.status.indexReady", { count: status.notes });
  };

  return (
    <footer class="nstatus" data-tour="status">
      <span class="nstatus__item">{t("notes.status.notes", { count: noteCount() })}</span>

      <Show when={activeTab()}>
        {/* 图片标签没有正文，也没有光标：字数与行列号对它是假的 */}
        <Show when={activeTab()?.kind !== "image"}>
          <span class="nstatus__item">{t("notes.status.words", { count: words() })}</span>
          <span class="nstatus__item">{t("notes.status.chars", { count: chars() })}</span>
          <Show when={cursor()}>
            {(pos) => (
              <span class="nstatus__item">
                {t("notes.status.line", { line: pos().line, column: pos().column })}
              </span>
            )}
          </Show>
        </Show>
        <button
          class="nstatus__item nstatus__btn"
          title={t("notes.status.backlinksHint")}
          onClick={() => showAside("backlinks")}
        >
          {t("notes.status.backlinks", { count: links().backlinks.length })}
        </button>
      </Show>

      <span class="nstatus__gap" />

      <span class="nstatus__item" title={workspace.vault ?? undefined}>
        {indexLabel()}
      </span>
      <span
        class="nstatus__item"
        classList={{ "is-dirty": activeTab()?.dirty === true }}
        aria-live="polite"
      >
        {saveLabel()}
      </span>
    </footer>
  );
}

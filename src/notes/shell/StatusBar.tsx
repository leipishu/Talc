import { Show, createDeferred, createMemo } from "solid-js";
import { countWords } from "../../app/text";
import { t } from "../../i18n";
import { cursor, noteCount, saving } from "../store/status";
import { activeTab } from "../store/tabs";
import { workspace } from "../store/workspace";

/** 状态栏只读会话的少量派生值。正文用 `createDeferred` 延后一拍：
 *  输入时状态栏晚 100ms 更新，用户看不出来，但省掉了每键一次全文计数。 */
export function StatusBar() {
  const text = createMemo(() => activeTab()?.text ?? "");
  const deferred = createDeferred(text);
  const words = createMemo(() => countWords(deferred()));
  const chars = createMemo(() => deferred().length);

  const modeLabel = (): string =>
    activeTab()?.mode === "source" ? t("notes.mode.source") : t("notes.mode.live");

  const saveLabel = (): string => {
    if (saving()) return t("notes.status.saving");
    return activeTab()?.dirty ? t("notes.status.unsaved") : t("notes.status.saved");
  };

  return (
    <footer class="nstatus">
      <span class="nstatus__item">{t("notes.status.notes", { count: noteCount() })}</span>

      <Show when={activeTab()}>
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

      <span class="nstatus__gap" />

      <span class="nstatus__item">{modeLabel()}</span>
      <span
        class="nstatus__item"
        classList={{ "is-dirty": activeTab()?.dirty === true }}
        aria-live="polite"
      >
        {saveLabel()}
      </span>
      <span class="nstatus__item nstatus__vault" title={workspace.vault ?? undefined}>
        {t("notes.status.local")}
      </span>
    </footer>
  );
}

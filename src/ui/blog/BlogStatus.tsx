import { Show, createDeferred, createMemo } from "solid-js";
import { cursor } from "../../app/cursor";
import { useMode } from "../../app/modes/context";
import { focusPane, paneTab, paneText, tabById } from "../../app/modes/store";
import { countWords } from "../../app/text";
import { t } from "../../i18n";

/** 博客的底栏：字数 · 字符 · 行列 · 存盘状态，与笔记状态栏同一套信息。
 *
 *  只读焦点栏：分屏时在哪一栏写作，底栏就显示哪一篇的计数与光标。
 *  正文用 `createDeferred` 延后一拍，输入时底栏晚 100ms 更新，省掉每键一次全文计数。 */
export function BlogStatus() {
  const ctx = useMode();
  const pane = () => focusPane(ctx.id);
  const tab = () => tabById(ctx.id, paneTab(ctx.id, pane()));

  const text = createMemo(() => paneText(ctx.id, pane()));
  const deferred = createDeferred(text);
  const words = createMemo(() => countWords(deferred()));
  const chars = createMemo(() => deferred().length);

  return (
    <footer class="bstatus" aria-live="polite">
      <Show when={tab()}>
        <span class="bstatus__item">{t("status.words", { count: words() })}</span>
        <span class="bstatus__item">{t("status.chars", { count: chars() })}</span>
        <Show when={cursor()}>
          {(pos) => (
            <span class="bstatus__item">
              {t("status.line", { line: pos().line, column: pos().column })}
            </span>
          )}
        </Show>
        <span class="bstatus__gap" />
        <span class="bstatus__item" classList={{ "is-dirty": tab()?.dirty === true }}>
          {tab()?.dirty ? t("status.dirty") : t("status.saved")}
        </span>
      </Show>
    </footer>
  );
}

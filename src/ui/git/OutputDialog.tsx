import { For, Show } from "solid-js";
import { t } from "../../i18n";
import { Button } from "../kit/core/Button";
import { Dialog } from "../kit/overlay/Dialog";
import { gitOutput } from "./output";

const KIND_TEXT: Record<string, string> = {
  done: "ok",
  conflict: "conflict",
  blocked: "blocked",
  failed: "failed",
};

/** Git 原始输出：最近 20 次写操作的结果与 stderr，失败时用来定位原因。 */
export function OutputDialog(props: { open: boolean; onClose: () => void }) {
  return (
    <Show when={props.open}>
      <Dialog label={t("git.output")} size="lg" class="gitout" onClose={props.onClose}>
        <header class="gitout__head">
          <span class="gitout__title">{t("git.output")}</span>
          <span class="gitout__hint">{t("git.outputHint")}</span>
        </header>
        <div class="gitout__body">
          <Show
            when={gitOutput().length > 0}
            fallback={<p class="empty-state">{t("git.outputEmpty")}</p>}
          >
            <For each={gitOutput()}>
              {(entry) => (
                <div class="gitout__item" data-kind={entry.kind}>
                  <div class="gitout__row">
                    <span class="gitout__label">{entry.label}</span>
                    <span class="gitout__kind">
                      {KIND_TEXT[entry.kind] ?? entry.kind}
                      {entry.code ? ` · ${entry.code}` : ""}
                    </span>
                    <span class="gitout__time">{new Date(entry.time).toLocaleTimeString()}</span>
                  </div>
                  <Show when={entry.message.trim()}>
                    <pre class="gitout__text">{entry.message}</pre>
                  </Show>
                  <Show when={entry.output.trim()}>
                    <pre class="gitout__text">{entry.output}</pre>
                  </Show>
                </div>
              )}
            </For>
          </Show>
        </div>
        <footer class="ui-dialog__foot">
          <Button size="sm" onClick={props.onClose}>
            {t("git.close")}
          </Button>
        </footer>
      </Dialog>
    </Show>
  );
}

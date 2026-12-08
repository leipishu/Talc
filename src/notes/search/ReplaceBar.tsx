import { Show } from "solid-js";
import { t } from "../../i18n";
import type { useReplace } from "./useReplace";
import { Button } from "../../ui/kit/core/Button";

/** 替换输入行：只在"替换"按钮打开时出现。 */
export function ReplaceBar(props: { replace: ReturnType<typeof useReplace> }) {
  return (
    <Show when={props.replace.replacing()}>
      <div class="nsearch__replace">
        <input
          class="nsearch__input"
          placeholder={t("notes.search.replacement")}
          value={props.replace.replacement()}
          onInput={(event) => props.replace.setReplacement(event.currentTarget.value)}
        />
        <Button
          size="sm"
          disabled={props.replace.busy() || props.replace.total() === 0}
          onClick={() => void props.replace.apply()}
        >
          {t("notes.search.replaceAll", { count: props.replace.total() })}
        </Button>
      </div>
    </Show>
  );
}

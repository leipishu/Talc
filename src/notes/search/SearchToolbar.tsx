import { Show } from "solid-js";
import { t } from "../../i18n";
import type { SearchResult } from "../../ipc/notes";
import { ReplaceBar } from "./ReplaceBar";
import type { useReplace } from "./useReplace";
import { Button } from "../../ui/kit/core/Button";

type Replace = ReturnType<typeof useReplace>;

/** 搜索框、替换框与统计行。输入、替换、计数都在这里，结果区只管列表。 */
export function SearchToolbar(props: {
  query: string;
  onQuery: (value: string) => void;
  onKeyDown: (event: KeyboardEvent) => void;
  replace: Replace;
  result: SearchResult;
  debounced: string;
}) {
  return (
    <>
      <div class="nsearch__head">
        <input
          class="nsearch__input"
          placeholder={t("notes.search.placeholder")}
          value={props.query}
          spellcheck={false}
          onInput={(event) => props.onQuery(event.currentTarget.value)}
          onKeyDown={(event) => props.onKeyDown(event)}
        />
        <Button
          size="sm"
          on={props.replace.replacing()}
          title={t("notes.search.replace")}
          onClick={() => props.replace.setReplacing(!props.replace.replacing())}
        >
          {t("notes.search.replace")}
        </Button>
      </div>

      <ReplaceBar replace={props.replace} />

      <div class="nsearch__meta">
        <Show
          when={props.debounced.trim()}
          fallback={<span class="nsearch__hint">{t("notes.search.syntax")}</span>}
        >
          <span>
            {t("notes.search.summary", {
              count: props.result.total,
              files: props.result.files,
            })}
          </span>
          <Show when={props.result.truncated}>
            <span class="nsearch__more">{t("notes.search.truncated")}</span>
          </Show>
        </Show>
      </div>
    </>
  );
}

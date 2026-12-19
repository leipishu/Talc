import { For } from "solid-js";
import { MODES } from "../../app/modes/registry";
import { t } from "../../i18n";
import type { Filter } from "./data";

const OPTIONS: Array<{ id: Filter; label: () => string }> = [
  { id: "all", label: () => t("launcher.filter.all") },
  { id: "notes", label: () => MODES.notes.label },
  { id: "blog", label: () => MODES.blog.label },
  { id: "simple", label: () => MODES.simple.label },
  { id: "pinned", label: () => t("launcher.filter.pinned") },
];

/** 工作区页的筛选：替代原来活动栏上的笔记/博客/收藏入口。 */
export function FilterBar(props: {
  value: Filter;
  counts: Record<Filter, number>;
  onPick: (filter: Filter) => void;
}) {
  return (
    <div class="wtb-filter" role="group" aria-label={t("launcher.filter.label")}>
      <For each={OPTIONS}>
        {(item) => (
          <button
            class="ui-hit wtb-filter__btn"
            classList={{ "is-on": props.value === item.id }}
            aria-pressed={props.value === item.id}
            title={`${item.label()} · ${props.counts[item.id]}`}
            onClick={() => props.onPick(item.id)}
          >
            {item.label()}
            <em>{props.counts[item.id]}</em>
          </button>
        )}
      </For>
    </div>
  );
}

import { For } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { t } from "../../i18n";
import { IconCalendar, IconFocus, IconGlobe, IconGrid, IconNote } from "../icons";
import { IconButton } from "../kit/core/IconButton";
import type { Filter } from "./data";
import { IconStar } from "./star";
import type { LauncherView } from "./state";

/** 活动栏：五个入口都落到同一个 filter()；底部的专注开关保留原极简视图的往返。 */
export function ActivityBar(props: {
  filter: Filter;
  counts: Record<Filter, number>;
  onFilter: (filter: Filter) => void;
  view: LauncherView;
  onView: (view: LauncherView) => void;
}) {
  const items = () => [
    {
      id: "all" as const,
      icon: IconGrid,
      label: t("launcher.workbench.all"),
      count: props.counts.all,
    },
    { id: "notes" as const, icon: IconNote, label: MODES.notes.label, count: props.counts.notes },
    { id: "blog" as const, icon: IconGlobe, label: MODES.blog.label, count: props.counts.blog },
    {
      id: "pinned" as const,
      icon: IconStar,
      label: t("launcher.workbench.favorites"),
      count: props.counts.pinned,
    },
    {
      id: "writing" as const,
      icon: IconCalendar,
      label: t("launcher.workbench.writing"),
      count: 0,
    },
  ];
  const focusLabel = () => (props.view === "minimal" ? t("launcher.cards") : t("launcher.minimal"));
  return (
    <nav class="rail wtb-rail" aria-label={t("launcher.workbench.all")}>
      <For each={items()}>
        {(item) => (
          <IconButton
            label={item.label}
            on={props.filter === item.id}
            onClick={() => props.onFilter(item.id)}
          >
            <Dynamic component={item.icon} size={17} />
            {item.count > 0 ? <span>{item.count}</span> : null}
          </IconButton>
        )}
      </For>
      <span class="rail__gap" />
      <IconButton
        label={focusLabel()}
        on={props.view === "minimal"}
        onClick={() => props.onView(props.view === "minimal" ? "cards" : "minimal")}
      >
        <IconFocus size={17} />
      </IconButton>
    </nav>
  );
}

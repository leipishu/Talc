import { For } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { t } from "../../i18n";
import { IconCalendar, IconFocus, IconGlobe, IconGrid, IconNote } from "../icons";
import { Rail, RailButton, RailGap } from "../shell/Rail";
import type { Filter } from "./data";
import { IconStar } from "./star";
import type { LauncherView } from "./state";

/** 活动条沿用笔记/博客的 Rail 与 RailButton，选中样式只有一份。 */
export function ActivityBar(props: {
  filter: Filter;
  onFilter: (filter: Filter) => void;
  view: LauncherView;
  onView: (view: LauncherView) => void;
}) {
  const items = () => [
    { id: "all" as const, icon: IconGrid, label: t("launcher.workbench.all") },
    { id: "notes" as const, icon: IconNote, label: MODES.notes.label },
    { id: "blog" as const, icon: IconGlobe, label: MODES.blog.label },
    { id: "pinned" as const, icon: IconStar, label: t("launcher.workbench.favorites") },
    { id: "writing" as const, icon: IconCalendar, label: t("launcher.workbench.writing") },
  ];
  const focusLabel = () => (props.view === "minimal" ? t("launcher.cards") : t("launcher.minimal"));
  return (
    <Rail label={t("launcher.workbench.all")}>
      <For each={items()}>
        {(item) => (
          <RailButton
            label={item.label}
            icon={<Dynamic component={item.icon} size={18} />}
            on={() => props.filter === item.id}
            onClick={() => props.onFilter(item.id)}
          />
        )}
      </For>
      <RailGap />
      <RailButton
        label={focusLabel()}
        icon={<IconFocus size={16} />}
        on={() => props.view === "minimal"}
        onClick={() => props.onView(props.view === "minimal" ? "cards" : "minimal")}
      />
    </Rail>
  );
}

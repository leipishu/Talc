import { MODES } from "../../app/modes/registry";
import { workspaceKey, workspaces } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconChevron } from "../icons";
import type { Filter } from "./data";
import type { LauncherState } from "./state";

export function filterLabel(filter: Filter): string {
  if (filter === "all") return t("launcher.workbench.all");
  if (filter === "pinned") return t("launcher.workbench.favorites");
  if (filter === "writing") return t("launcher.workbench.writing");
  return MODES[filter].label;
}

function currentCrumb(state: LauncherState): string {
  const selected = workspaces().find((entry) => workspaceKey(entry) === state.selected());
  return selected?.name ?? filterLabel(state.filter());
}

/** 主区顶条：只显示当前位置，切视图与自定义布局都不再出现。 */
export function Toolbar(props: { state: LauncherState }) {
  return (
    <div class="wtb-top">
      <div class="wtb-crumb">
        <span>{t("launcher.cards")}</span>
        <IconChevron size={10} />
        <b>{currentCrumb(props.state)}</b>
      </div>
    </div>
  );
}

import { Show } from "solid-js";
import { workspaceKey, workspaces } from "../../app/workspaces";
import { t } from "../../i18n";
import type { LauncherActions } from "./actions";
import { WorkspaceDetail } from "./detail";
import type { LauncherState } from "./state";

/** 工作区页右栏：只负责选中项详情；左栏列表由 Launcher 作为通用侧栏常驻。 */
export function WorkspacesPage(props: { state: LauncherState; actions: LauncherActions }) {
  const selected = () =>
    workspaces().find((entry) => workspaceKey(entry) === props.state.selected());
  return (
    <Show
      keyed
      when={selected()}
      fallback={
        <div class="wtb-page">
          <p class="wtb-muted">{t("launcher.workbench.emptyPreview")}</p>
        </div>
      }
    >
      {(entry) => (
        <div class="wtb-page">
          <WorkspaceDetail entry={entry} actions={props.actions} />
        </div>
      )}
    </Show>
  );
}

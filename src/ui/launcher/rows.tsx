import type { WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconX } from "../icons";
import { IconStar } from "./star";

/** 行尾的置顶与移除：侧栏和主区列表共用一套紧凑图标按钮。 */
export function RowActions(props: {
  entry: WorkspaceEntry;
  onPin: () => void;
  onRemove: () => void;
}) {
  return (
    <span class="ws-row__acts">
      <button
        class="ws-act ui-hit"
        classList={{ "is-on": props.entry.pinned }}
        title={props.entry.pinned ? t("launcher.unpin") : t("launcher.pin")}
        onClick={(event) => {
          event.stopPropagation();
          props.onPin();
        }}
      >
        <IconStar size={12} />
      </button>
      <button
        class="ws-act ui-hit"
        title={t("launcher.remove")}
        onClick={(event) => {
          event.stopPropagation();
          props.onRemove();
        }}
      >
        <IconX size={11} />
      </button>
    </span>
  );
}

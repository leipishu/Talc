import { setSettingsOpen } from "../../app/settings";
import { t } from "../../i18n";
import { IconFolder, IconGear } from "../../ui/icons";
import { workspace, setWorkspace } from "../store/workspace";

/** 活动条：只放已经可用的入口。
 *  搜索、标签、书签、图谱在后续里程碑接入，不提前摆一个点了没反应的图标。 */
export function Ribbon() {
  const toggleFiles = (): void => {
    setWorkspace("left", "open", !workspace.left.open);
  };

  return (
    <nav class="nribbon" aria-label={t("notes.side.files")}>
      <button
        class="nribbon__btn"
        classList={{ "is-on": workspace.left.open }}
        title={t("notes.side.files")}
        aria-label={t("notes.side.files")}
        aria-pressed={workspace.left.open}
        onClick={toggleFiles}
      >
        <IconFolder size={18} />
      </button>

      <div class="nribbon__gap" />

      <button
        class="nribbon__btn"
        title={t("notes.side.settings")}
        aria-label={t("notes.side.settings")}
        onClick={() => setSettingsOpen(true)}
      >
        <IconGear size={18} />
      </button>
    </nav>
  );
}

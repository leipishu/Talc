import { setSettingsOpen } from "../../app/settings";
import { t } from "../../i18n";
import { IconFolder, IconGear, IconTrash } from "../../ui/icons";
import { workspace, setWorkspace } from "../store/workspace";

/** 活动条：只放已经可用的入口。
 *  搜索、标签、书签、图谱在后续里程碑接入，不提前摆一个点了没反应的图标。 */
export function Ribbon() {
  /** 点同一个入口再点一次就收起侧栏；点另一个入口则换视图并展开。 */
  const show = (view: "files" | "trash"): void => {
    const same = workspace.left.view === view;
    setWorkspace("left", "view", view);
    setWorkspace("left", "open", same ? !workspace.left.open : true);
  };

  return (
    <nav class="nribbon" aria-label={t("notes.side.files")}>
      <button
        class="nribbon__btn"
        classList={{ "is-on": workspace.left.open && workspace.left.view === "files" }}
        title={t("notes.side.files")}
        aria-label={t("notes.side.files")}
        aria-pressed={workspace.left.open && workspace.left.view === "files"}
        onClick={() => show("files")}
      >
        <IconFolder size={18} />
      </button>

      <button
        class="nribbon__btn"
        classList={{ "is-on": workspace.left.open && workspace.left.view === "trash" }}
        title={t("notes.trash.title")}
        aria-label={t("notes.trash.title")}
        aria-pressed={workspace.left.open && workspace.left.view === "trash"}
        onClick={() => show("trash")}
      >
        <IconTrash size={18} />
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

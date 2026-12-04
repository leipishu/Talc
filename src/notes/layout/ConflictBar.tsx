import { Show, createResource, createSignal } from "solid-js";
import { Portal } from "solid-js/web";
import { normalizeEol } from "../../doc/eol";
import { t } from "../../i18n";
import { readNote } from "../fs";
import { resolveConflict } from "../store/conflicts";
import { workspace } from "../store/workspace";

type Choice = "local" | "disk";

/** 两栏对比：没有 diff 库，但"两边各自长什么样"已经够判断了。 */
function ConflictDiff(props: {
  local: string;
  disk: string;
  onChoose: (choice: Choice) => void;
  onClose: () => void;
}) {
  // 窗格有 overflow: hidden，弹窗必须挂到 body 上才不会被裁
  return (
    <Portal>
      <div class="ndiff" onClick={props.onClose}>
        <div class="ndiff__panel" onClick={(event) => event.stopPropagation()}>
          <header class="ndiff__head">{t("notes.conflict.title")}</header>
          <div class="ndiff__body">
            <div class="ndiff__col">
              <h4>{t("notes.conflict.local")}</h4>
              <pre>{props.local}</pre>
            </div>
            <div class="ndiff__col">
              <h4>{t("notes.conflict.disk")}</h4>
              <pre>{props.disk}</pre>
            </div>
          </div>
          <footer class="ndiff__foot">
            <button class="nbtn nbtn--tiny" onClick={() => props.onChoose("local")}>
              {t("notes.conflict.keepLocal")}
            </button>
            <button class="nbtn nbtn--tiny" onClick={() => props.onChoose("disk")}>
              {t("notes.conflict.loadDisk")}
            </button>
            <button class="nbtn nbtn--tiny" onClick={props.onClose}>
              {t("settings.close")}
            </button>
          </footer>
        </div>
      </div>
    </Portal>
  );
}

/** 冲突提示条：磁盘和本地都改过时浮在编辑器上方，三个出口都要给。 */
export function ConflictBar(props: { tabId: string }) {
  const [diff, setDiff] = createSignal(false);
  const tab = () => workspace.tabs[props.tabId];

  const [disk] = createResource(
    () => (diff() ? (workspace.vault ?? "") : null),
    async (root) => {
      const path = tab()?.path;
      if (!root || !path) return "";
      try {
        return normalizeEol(path, await readNote(root, path));
      } catch {
        return "";
      }
    },
  );

  const choose = (choice: Choice): void => {
    setDiff(false);
    void resolveConflict(props.tabId, choice);
  };

  return (
    <>
      <div class="nconflict">
        <span class="nconflict__text">{t("notes.conflict.title")}</span>
        <button class="nbtn nbtn--tiny" onClick={() => choose("local")}>
          {t("notes.conflict.keepLocal")}
        </button>
        <button class="nbtn nbtn--tiny" onClick={() => choose("disk")}>
          {t("notes.conflict.loadDisk")}
        </button>
        <button class="nbtn nbtn--tiny" onClick={() => setDiff(true)}>
          {t("notes.conflict.compare")}
        </button>
      </div>

      <Show when={diff()}>
        <ConflictDiff
          local={tab()?.text ?? ""}
          disk={disk() ?? ""}
          onChoose={choose}
          onClose={() => setDiff(false)}
        />
      </Show>
    </>
  );
}

import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import { reloadFromDisk } from "../../app/document";
import type { Pane } from "../../app/modes/types";
import { Editor } from "../../editor/Editor";
import { t } from "../../i18n";
import { PropsBar } from "../props/PropsBar";
import { Toolbar } from "./Toolbar";

/** 一栏的完整编辑面：属性条 → 格式栏（所见即所得）→ 冲突提示 → 编辑器。
 *  两栏各挂一份，各自编辑自己那一篇。 */
export function EditorSurface(props: { pane?: Pane; onClose?: () => void }) {
  const ctx = useMode();
  const pane = () => props.pane ?? "main";

  const reload = () => {
    const path = ctx.session.docPath;
    if (path) void reloadFromDisk(path);
  };

  return (
    <>
      <PropsBar pane={pane()} onClose={props.onClose} />
      <Show when={ctx.session.view === "wysiwyg"}>
        <Toolbar pane={pane()} />
      </Show>
      <Show when={pane() === "main" && ctx.session.external}>
        <div class="conflict">
          <span class="conflict__text">{t("editor.external")}</span>
          <button class="btn btn--tiny" onClick={reload}>
            {t("editor.externalReload")}
          </button>
          <button class="btn btn--tiny btn--ghost" onClick={() => ctx.patch({ external: false })}>
            {t("editor.externalKeep")}
          </button>
        </div>
      </Show>
      <Editor pane={pane()} />
    </>
  );
}

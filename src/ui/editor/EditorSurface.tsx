import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import { reloadFromDisk } from "../../app/document";
import { Editor } from "../../editor/Editor";
import { t } from "../../i18n";
import { PropsBar } from "../props/PropsBar";
import { Toolbar } from "./Toolbar";

/** 纸的组成：属性条 → 格式栏（所见即所得）→ 冲突提示 → 编辑器。
 *  属性条常驻在纸的顶部：折叠时一行摘要，点开就地编辑 front-matter。 */
export function EditorSurface() {
  const ctx = useMode();

  const reload = () => {
    const path = ctx.session.docPath;
    if (path) void reloadFromDisk(path);
  };

  return (
    <>
      <PropsBar />
      <Show when={ctx.session.view === "wysiwyg"}>
        <Toolbar />
      </Show>
      <Show when={ctx.session.external}>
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
      <Editor />
    </>
  );
}

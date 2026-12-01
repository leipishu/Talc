import { Show } from "solid-js";
import { currentMode, fileName, sessions } from "../../app/modes";
import { setDocInfoOpen } from "../../app/store";
import { t } from "../../i18n";
import { PropsPanel } from "../PropsPanel";

function shortPath(path: string | null): string {
  if (!path) return t("docinfo.unsaved");
  const parts = path.replace(/\\/g, "/").split("/");
  return parts.length <= 2 ? path : `…/${parts.slice(-2).join("/")}`;
}

/** 文档属性浮层：挂在文件名正下方，改的是同一份 front-matter。
 *  写作时它不存在，需要时才出现——不再把正文往下顶。
 *  挂在 App 上而不是顶栏里：顶栏有 z-index，浮层留在里面永远飞不出那层。 */
export function DocInfo() {
  const id = () => currentMode();
  const close = () => setDocInfoOpen(false);

  return (
    <Show when={id()}>
      {(mode) => (
        <>
          <div class="docinfo__scrim" onClick={close} />
          <div class="docinfo" role="dialog" aria-label={t("docinfo.title")}>
            <header class="docinfo__head">
              <div class="docinfo__name">{fileName(mode())}</div>
              <div class="docinfo__path" title={sessions[mode()].docPath ?? ""}>
                {shortPath(sessions[mode()].docPath)}
              </div>
            </header>

            <div class="docinfo__body">
              <PropsPanel />
            </div>

            <Show when={sessions[mode()].dirty}>
              <footer class="docinfo__foot">{t("docinfo.dirty")}</footer>
            </Show>
          </div>
        </>
      )}
    </Show>
  );
}

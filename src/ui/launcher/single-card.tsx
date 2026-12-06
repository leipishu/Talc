import { Show } from "solid-js";
import { baseName } from "../../app/paths";
import { t } from "../../i18n";
import { IconFolder, IconPlus } from "../icons";
import type { LauncherActions } from "./actions";
import { singleRoot, type SingleKind } from "./single";

/** 单一入口：绑定一个文件夹，之后一键打开；首次给「打开文件夹 / 创建」。 */
export function SingleBody(props: { kind: SingleKind; actions: LauncherActions }) {
  const root = () => singleRoot(props.kind);
  const title = () => (props.kind === "note" ? t("launcher.singleNote") : t("launcher.singleBlog"));
  return (
    <>
      <div class="wcard__top">
        <span class="wcard__title">{title()}</span>
      </div>
      <Show
        when={root()}
        fallback={
          <>
            <p class="single__hint">{t("launcher.singleHint")}</p>
            <div class="single__actions">
              <button class="single__btn" onClick={() => void props.actions.pickSingle(props.kind)}>
                <IconFolder size={12} />
                {t("cmd.openFolder")}
              </button>
              <button
                class="single__btn single__btn--ghost"
                onClick={() => void props.actions.createSingle(props.kind)}
              >
                <IconPlus size={12} />
                {t("launcher.create")}
              </button>
            </div>
          </>
        }
      >
        {(path) => (
          <>
            <div class="wcard__name">{baseName(path())}</div>
            <div class="wcard__path">{path()}</div>
            <div class="wcard__foot">
              <button class="ws-cta" onClick={() => props.actions.openSingle(props.kind)}>
                {t("launcher.open")}
              </button>
            </div>
          </>
        )}
      </Show>
    </>
  );
}

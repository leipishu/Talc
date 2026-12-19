import { Show } from "solid-js";
import { baseName } from "../../app/paths";
import { t } from "../../i18n";
import { IconFolder, IconPlus } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { singleRoot, type SingleKind } from "./single";

/** 单一入口：绑定一个文件夹，之后一键打开；首次给「打开文件夹 / 创建」。 */
export function SingleBody(props: { kind: SingleKind; actions: LauncherActions }) {
  const root = () => singleRoot(props.kind);
  const title = () => (props.kind === "note" ? t("launcher.singleNote") : t("launcher.singleBlog"));
  return (
    <>
      <div class="wtb-mod__head">
        <span class="wcard__title">{title()}</span>
      </div>
      <Show
        when={root()}
        fallback={
          <>
            <p class="single__hint">{t("launcher.singleHint")}</p>
            <div class="single__actions">
              <Button
                size="sm"
                appearance="ghost"
                icon={<IconFolder size={12} />}
                onClick={() => void props.actions.pickSingle(props.kind)}
              >
                {t("cmd.openFolder")}
              </Button>
              <Button
                size="sm"
                appearance="ghost"
                icon={<IconPlus size={12} />}
                onClick={() => void props.actions.createSingle(props.kind)}
              >
                {t("launcher.create")}
              </Button>
            </div>
          </>
        }
      >
        {(path) => (
          <>
            <div class="wtb-mod__name">{baseName(path())}</div>
            <div class="wcard__path">{path()}</div>
            <div class="wtb-mod__foot">
              <Button
                size="sm"
                tone="accent"
                appearance="solid"
                onClick={() => props.actions.openSingle(props.kind)}
              >
                {t("launcher.open")}
              </Button>
            </div>
          </>
        )}
      </Show>
    </>
  );
}

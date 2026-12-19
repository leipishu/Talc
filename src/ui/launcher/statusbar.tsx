import { dayKey, wordsOn } from "../../app/activity";
import { locale, t } from "../../i18n";
import type { LauncherState } from "./state";

/** 底栏沿用博客模式 .bstatus 的密度与表面，只铺在主区下面。 */
export function Statusbar(props: { state: LauncherState }) {
  const words = () => wordsOn(dayKey(Date.now()));
  return (
    <footer class="bstatus">
      <span class="bstatus__item">
        {t("launcher.workbench.workspaceCount", { count: props.state.counts().all })}
      </span>
      <span class="bstatus__item">
        {t("launcher.clockWords", { count: words().toLocaleString(locale()) })}
      </span>
      <span class="bstatus__gap" />
      <span class="bstatus__item">{t("launcher.workbench.shortcuts")}</span>
    </footer>
  );
}

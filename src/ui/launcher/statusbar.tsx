import { dayKey, wordsOn } from "../../app/activity";
import { locale, t } from "../../i18n";
import type { LauncherState } from "./state";

/** 启动台状态栏：只说工作区数、今日字数与两枚入口提示，不搬编辑器状态栏。 */
export function Statusbar(props: { state: LauncherState }) {
  const words = () => wordsOn(dayKey(Date.now()));
  return (
    <footer class="side__foot wtb-status">
      <span>{t("launcher.workbench.workspaceCount", { count: props.state.counts().all })}</span>
      <span>{t("launcher.workbench.todayWords", { count: words().toLocaleString(locale()) })}</span>
      <span data-right>{t("launcher.workbench.shortcuts")}</span>
    </footer>
  );
}

import { For } from "solid-js";
import { Dynamic } from "solid-js/web";
import { t } from "../../i18n";
import { IconCalendar, IconFolder, IconHome } from "../icons";
import { Rail, RailButton } from "../shell/Rail";
import type { LauncherPage } from "./state";

/** 启动台活动条：主页 / 工作区 / 写作记录三个独立页面。 */
export function ActivityBar(props: { page: LauncherPage; onPage: (page: LauncherPage) => void }) {
  const items = () => [
    { id: "home" as const, icon: IconHome, label: t("launcher.page.home") },
    { id: "workspaces" as const, icon: IconFolder, label: t("launcher.page.workspaces") },
    { id: "journal" as const, icon: IconCalendar, label: t("launcher.page.journal") },
  ];
  return (
    <Rail label={t("launcher.page.home")}>
      <For each={items()}>
        {(item) => (
          <RailButton
            label={item.label}
            icon={<Dynamic component={item.icon} size={18} />}
            on={() => props.page === item.id}
            onClick={() => props.onPage(item.id)}
          />
        )}
      </For>
    </Rail>
  );
}

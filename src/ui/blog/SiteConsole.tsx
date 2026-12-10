import { Match, Switch, createSignal } from "solid-js";
import { t } from "../../i18n";
import { Segmented } from "../kit/core/Segmented";
import { CheckList } from "./CheckList";
import { ConfigList } from "./ConfigList";
import { DataList } from "./DataList";
import { ThemePanel } from "./ThemePanel";
import { DevPanel } from "./DevPanel";

type ConsoleTab = "config" | "data" | "theme" | "check" | "preview";

/** 站点控制台：配置 / 数据 / 主题 / 检查 / 预览。
 *
 *  它是一栏的正文（虚拟标签），不是侧栏面板——侧栏放不下 20 个键。
 *  预览目前只有服务器控制（起停、状态、日志），画面在 M4 接。
 *
 *  滚动容器复用 `.art-list`（列表用的那套），不新加类名：
 *  样式棘轮只允许类名总数变小。 */
export function SiteConsole(props: { root: string }) {
  const [tab, setTab] = createSignal<ConsoleTab>("config");

  return (
    <>
      <div class="art-new">
        <Segmented
          size="sm"
          value={tab()}
          label={t("console.title")}
          options={[
            { id: "config", label: t("site.tabConfig") },
            { id: "data", label: t("site.tabData") },
            { id: "theme", label: t("site.tabTheme") },
            { id: "check", label: t("site.tabCheck") },
            { id: "preview", label: t("site.tabPreview") },
          ]}
          onPick={setTab}
        />
      </div>
      <div class="art-list">
        <Switch>
          <Match when={tab() === "config"}>
            <ConfigList root={props.root} />
          </Match>
          <Match when={tab() === "data"}>
            <DataList root={props.root} />
          </Match>
          <Match when={tab() === "theme"}>
            <ThemePanel root={props.root} />
          </Match>
          <Match when={tab() === "check"}>
            <CheckList root={props.root} />
          </Match>
          <Match when={tab() === "preview"}>
            <DevPanel root={props.root} />
          </Match>
        </Switch>
      </div>
    </>
  );
}

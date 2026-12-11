import { Match, Switch, createSignal } from "solid-js";
import { t } from "../../i18n";
import { Segmented } from "../kit/core/Segmented";
import { CheckList } from "./CheckList";
import { ConfigFiles } from "./ConfigFiles";
import { ConfigList } from "./ConfigList";
import { DataList } from "./DataList";
import { ThemePanel } from "./ThemePanel";
import { DevPanel } from "./DevPanel";

type ConsoleTab = "config" | "files" | "data" | "theme" | "check" | "preview";

/** 页签条单独成组件：控制台本体只留"哪一页、哪份文件"这件事。 */
function ConsoleTabs(props: { value: ConsoleTab; onPick: (tab: ConsoleTab) => void }) {
  return (
    <div class="art-new">
      <Segmented
        size="sm"
        value={props.value}
        label={t("console.title")}
        options={[
          { id: "config", label: t("site.tabConfig") },
          { id: "files", label: t("site.tabFiles") },
          { id: "data", label: t("site.tabData") },
          { id: "theme", label: t("site.tabTheme") },
          { id: "check", label: t("site.tabCheck") },
          { id: "preview", label: t("site.tabPreview") },
        ]}
        onPick={props.onPick}
      />
    </div>
  );
}

/** 站点控制台：配置 / 文件 / 数据 / 主题 / 检查 / 预览。
 *
 *  它是一栏的正文（虚拟标签），不是侧栏面板——侧栏放不下二十个键。
 *  「配置」是表单视角（一个键一张卡片），「文件」是原文视角（一份文件一个编辑器）：
 *  表单改不了的 TS/JS、数据表、翻译表都在后者里改。
 *
 *  滚动容器复用 `.art-list`（列表用的那套），不新加类名：
 *  样式棘轮只允许类名总数变小。 */
export function SiteConsole(props: { root: string }) {
  const [tab, setTab] = createSignal<ConsoleTab>("config");
  const [file, setFile] = createSignal<string | null>(null);
  // 文件页的未保存状态提到这里：切走页签会卸载编辑器，不拦一道就等于静默丢弃
  const [dirty, setDirty] = createSignal(false);

  const change = (next: ConsoleTab) => {
    if (next === tab()) return;
    if (tab() === "files" && dirty() && !window.confirm(t("site.codeUnsavedSwitch"))) return;
    // 进文件页时编辑器会按磁盘重新载入，脏标记从 false 起步
    setDirty(false);
    setTab(next);
  };

  // 配置卡片上的「代码编辑」：记住是哪一份文件，切到文件页
  const edit = (path: string) => {
    setFile(path);
    change("files");
  };

  return (
    <>
      <ConsoleTabs value={tab()} onPick={change} />
      <div class="art-list">
        <Switch>
          <Match when={tab() === "config"}>
            <ConfigList root={props.root} onEditFile={edit} />
          </Match>
          <Match when={tab() === "files"}>
            <ConfigFiles
              root={props.root}
              file={file()}
              onPick={(path) => setFile(path)}
              onDirty={setDirty}
            />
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

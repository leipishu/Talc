import { For, Show } from "solid-js";
import { capabilities } from "../../app/capabilities";
import type { JSX } from "solid-js";
import { setSettingsOpen } from "../../app/settings";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import {
  IconBookmark,
  IconCalendar,
  IconFolder,
  IconGear,
  IconGraph,
  IconLinks,
  IconSearch,
  IconTag,
  IconTrash,
} from "../../ui/icons";
import { showAside } from "../aside/Aside";
import { openDaily } from "../daily/daily";
import { closeGraph, graphOpen, openGraph } from "../graph/store";
import { setWorkspace, workspace } from "../store/workspace";
import type { SideView } from "../store/types";

/** 活动条上的一个按钮。`on` 用访问器：`classList` 才会跟着状态变。
 *  `tour` 是功能导览的锚点，值与 `onboarding/tourSteps.ts` 里的 `target` 对应。 */
function RibbonButton(props: {
  label: string;
  icon: JSX.Element;
  onClick: () => void;
  on?: () => boolean;
  tour?: string;
}) {
  return (
    <button
      class="nribbon__btn"
      classList={{ "is-on": props.on?.() ?? false }}
      title={props.label}
      aria-label={props.label}
      aria-pressed={props.on?.() ?? false}
      data-tour={props.tour}
      onClick={props.onClick}
    >
      {props.icon}
    </button>
  );
}

/** 侧栏入口：点同一个再点一次收起，点另一个则换视图并展开。 */
function SideButton(props: {
  view: SideView;
  label: string;
  icon: JSX.Element;
  onShow: (view: SideView) => void;
}) {
  const on = (): boolean => workspace.left.open && workspace.left.view === props.view;
  return (
    <RibbonButton
      label={props.label}
      icon={props.icon}
      on={on}
      onClick={() => props.onShow(props.view)}
    />
  );
}

/** 左侧那组侧栏入口。顺序就是用户扫视的顺序：找文件 → 找内容 → 找分类 → 找收藏。 */
const SIDES: { view: SideView; label: MessageKey; icon: JSX.Element }[] = [
  { view: "files", label: "notes.side.files", icon: <IconFolder size={18} /> },
  { view: "search", label: "notes.side.search", icon: <IconSearch size={18} /> },
  { view: "tags", label: "notes.side.tags", icon: <IconTag size={18} /> },
  { view: "bookmarks", label: "notes.side.bookmarks", icon: <IconBookmark size={18} /> },
];

/** 活动条：只放已经可用的入口。 */
export function Ribbon() {
  const show = (view: SideView): void => {
    const same = workspace.left.view === view;
    setWorkspace("left", "view", view);
    setWorkspace("left", "open", same ? !workspace.left.open : true);
  };

  return (
    <nav class="nribbon" aria-label={t("notes.side.files")}>
      <For each={SIDES.filter((entry) => entry.view !== "bookmarks" || capabilities().bookmarks)}>
        {(entry) => (
          <SideButton view={entry.view} label={t(entry.label)} icon={entry.icon} onShow={show} />
        )}
      </For>

      <RibbonButton
        label={t("notes.side.links")}
        icon={<IconLinks size={18} />}
        on={() => workspace.right.open && workspace.right.view === "backlinks"}
        onClick={() => showAside("backlinks")}
      />

      <SideButton
        view="trash"
        label={t("notes.trash.title")}
        icon={<IconTrash size={18} />}
        onShow={show}
      />

      {/* 日记是个动作而不是面板：点一下跳到今天那一篇，不存在就建。
          命令面板里也有，但藏在那里等于没有入口。 */}
      <Show when={capabilities().daily}>
        <RibbonButton
          label={t("notes.daily.today")}
          icon={<IconCalendar size={18} />}
          tour="ribbon-daily"
          onClick={() => void openDaily(0)}
        />
      </Show>

      {/* 图谱铺在主区域上，不是侧栏视图：它要占满宽度才看得清结构 */}
      <Show when={capabilities().graph}>
        <RibbonButton
          label={t("notes.graph.title")}
          icon={<IconGraph size={18} />}
          tour="ribbon-graph"
          on={graphOpen}
          onClick={() => (graphOpen() ? closeGraph() : openGraph(null))}
        />
      </Show>

      <div class="nribbon__gap" />

      <RibbonButton
        label={t("notes.side.settings")}
        icon={<IconGear size={18} />}
        onClick={() => setSettingsOpen(true)}
      />
    </nav>
  );
}

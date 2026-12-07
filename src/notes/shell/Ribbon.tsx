import { For, Show } from "solid-js";
import { capabilities } from "../../app/capabilities";
import type { JSX } from "solid-js";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import {
  IconBookmark,
  IconCalendar,
  IconFolder,
  IconGraph,
  IconLinks,
  IconSearch,
  IconSidebarToggle,
  IconTag,
  IconTrash,
} from "../../ui/icons";
import { Rail, RailButton, RailGap } from "../../ui/shell/Rail";
import { showAside } from "../aside/Aside";
import { openDaily } from "../daily/daily";
import { closeGraph, graphOpen, openGraph } from "../graph/store";
import { setWorkspace, workspace } from "../store/workspace";
import type { SideView } from "../store/types";

/** 左侧那组侧栏入口。顺序就是用户扫视的顺序：找文件 → 找内容 → 找分类 → 找收藏。 */
const SIDES: { view: SideView; label: MessageKey; icon: JSX.Element }[] = [
  { view: "files", label: "notes.side.files", icon: <IconFolder size={18} /> },
  { view: "search", label: "notes.side.search", icon: <IconSearch size={18} /> },
  { view: "tags", label: "notes.side.tags", icon: <IconTag size={18} /> },
  { view: "bookmarks", label: "notes.side.bookmarks", icon: <IconBookmark size={18} /> },
];

/** 条底那一个：收起 / 展开左栏。和博客侧栏同一个手势、同一个图标。
 *  设置不在这里——顶栏齿轮与命令面板都能到，条底留给"把侧栏让开"
 *  （Ctrl+Shift+B 同效）。 */
function CollapseButton() {
  return (
    <RailButton
      label={workspace.left.open ? t("notes.side.collapse") : t("notes.side.expand")}
      icon={<IconSidebarToggle size={16} />}
      onClick={() => setWorkspace("left", "open", !workspace.left.open)}
    />
  );
}

/** 活动条：只放已经可用的入口。条本身与博客共用（见 ui/shell/Rail），
 *  这里只决定放哪些图标。 */
export function Ribbon() {
  const show = (view: SideView): void => {
    const same = workspace.left.view === view;
    setWorkspace("left", "view", view);
    setWorkspace("left", "open", same ? !workspace.left.open : true);
  };

  // 点同一个再点一次收起，点另一个则换视图并展开
  const on = (view: SideView) => () => workspace.left.open && workspace.left.view === view;

  return (
    <Rail label={t("notes.side.files")}>
      <For each={SIDES.filter((entry) => entry.view !== "bookmarks" || capabilities().bookmarks)}>
        {(entry) => (
          <RailButton
            label={t(entry.label)}
            icon={entry.icon}
            on={on(entry.view)}
            onClick={() => show(entry.view)}
          />
        )}
      </For>

      <RailButton
        label={t("notes.side.links")}
        icon={<IconLinks size={18} />}
        on={() => workspace.right.open && workspace.right.view === "backlinks"}
        onClick={() => showAside("backlinks")}
      />

      <RailButton
        label={t("notes.trash.title")}
        icon={<IconTrash size={18} />}
        on={on("trash")}
        onClick={() => show("trash")}
      />

      {/* 日记是个动作而不是面板：点一下跳到今天那一篇，不存在就建。
          命令面板里也有，但藏在那里等于没有入口。 */}
      <Show when={capabilities().daily}>
        <RailButton
          label={t("notes.daily.today")}
          icon={<IconCalendar size={18} />}
          tour="ribbon-daily"
          onClick={() => void openDaily(0)}
        />
      </Show>

      {/* 图谱铺在主区域上，不是侧栏视图：它要占满宽度才看得清结构 */}
      <Show when={capabilities().graph}>
        <RailButton
          label={t("notes.graph.title")}
          icon={<IconGraph size={18} />}
          tour="ribbon-graph"
          on={graphOpen}
          onClick={() => (graphOpen() ? closeGraph() : openGraph(null))}
        />
      </Show>

      <RailGap />
      <CollapseButton />
    </Rail>
  );
}

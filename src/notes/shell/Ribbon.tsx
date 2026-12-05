import type { JSX } from "solid-js";
import { setSettingsOpen } from "../../app/settings";
import { t } from "../../i18n";
import {
  IconBookmark,
  IconFolder,
  IconGear,
  IconGraph,
  IconLinks,
  IconSearch,
  IconTag,
  IconTrash,
} from "../../ui/icons";
import { showAside } from "../aside/Aside";
import { closeGraph, graphOpen, openGraph } from "../graph/store";
import { setWorkspace, workspace } from "../store/workspace";
import type { SideView } from "../store/types";

/** 活动条：只放已经可用的入口。 */
export function Ribbon() {
  /** 点同一个入口再点一次就收起侧栏；点另一个入口则换视图并展开。 */
  const show = (view: SideView): void => {
    const same = workspace.left.view === view;
    setWorkspace("left", "view", view);
    setWorkspace("left", "open", same ? !workspace.left.open : true);
  };

  const item = (view: SideView, label: string, icon: JSX.Element) => (
    <button
      class="nribbon__btn"
      classList={{ "is-on": workspace.left.open && workspace.left.view === view }}
      title={label}
      aria-label={label}
      aria-pressed={workspace.left.open && workspace.left.view === view}
      onClick={() => show(view)}
    >
      {icon}
    </button>
  );

  return (
    <nav class="nribbon" aria-label={t("notes.side.files")}>
      {item("files", t("notes.side.files"), <IconFolder size={18} />)}
      {item("search", t("notes.side.search"), <IconSearch size={18} />)}
      {item("tags", t("notes.side.tags"), <IconTag size={18} />)}
      {item("bookmarks", t("notes.side.bookmarks"), <IconBookmark size={18} />)}

      <button
        class="nribbon__btn"
        classList={{ "is-on": workspace.right.open && workspace.right.view === "backlinks" }}
        title={t("notes.side.links")}
        aria-label={t("notes.side.links")}
        aria-pressed={workspace.right.open && workspace.right.view === "backlinks"}
        onClick={() => showAside("backlinks")}
      >
        <IconLinks size={18} />
      </button>

      {item("trash", t("notes.trash.title"), <IconTrash size={18} />)}

      {/* 图谱铺在主区域上，不是侧栏视图：它要占满宽度才看得清结构 */}
      <button
        class="nribbon__btn"
        classList={{ "is-on": graphOpen() }}
        title={t("notes.graph.title")}
        aria-label={t("notes.graph.title")}
        aria-pressed={graphOpen()}
        onClick={() => (graphOpen() ? closeGraph() : openGraph(null))}
      >
        <IconGraph size={18} />
      </button>

      <div class="nribbon__gap" />

      <button
        class="nribbon__btn"
        title={t("notes.side.settings")}
        aria-label={t("notes.side.settings")}
        onClick={() => setSettingsOpen(true)}
      >
        <IconGear size={18} />
      </button>
    </nav>
  );
}

import { For, Match, Switch } from "solid-js";
import type { MessageKey } from "../../i18n";
import { t } from "../../i18n";
import { IconX } from "../../ui/icons";
import type { AsideView } from "../store/types";
import { setWorkspace, workspace } from "../store/workspace";
import { BacklinksPane } from "./BacklinksPane";
import { OutlinePane } from "./OutlinePane";
import { OutgoingPane } from "./OutgoingPane";
import { PropsPane } from "../props/PropsPane";
import { IconButton } from "../../ui/kit/core/IconButton";

/** 右栏：反链 / 出链 / 大纲 / 属性。
 *
 *  四个面板都是"当前这一篇"的视图，所以不需要各自的入口按钮——
 *  顶部的标签就能切换。窄屏时整栏收起，正文铺满。 */

const VIEWS: { id: AsideView; label: MessageKey }[] = [
  { id: "backlinks", label: "notes.aside.backlinks" },
  { id: "outgoing", label: "notes.aside.outgoing" },
  { id: "outline", label: "notes.aside.outline" },
  { id: "props", label: "notes.aside.props" },
];

export function showAside(view: AsideView): void {
  const same = workspace.right.open && workspace.right.view === view;
  setWorkspace("right", "view", view);
  setWorkspace("right", "open", same ? false : true);
}

export function Aside() {
  const view = (): AsideView => workspace.right.view as AsideView;

  return (
    <aside
      class="nside nside--right"
      data-tour="aside"
      style={{ width: `${workspace.right.width}px` }}
    >
      <div class="naside__tabs" role="tablist">
        <For each={VIEWS}>
          {(item) => (
            <button
              class="naside__tab"
              classList={{ "is-on": view() === item.id }}
              role="tab"
              aria-selected={view() === item.id}
              onClick={() => setWorkspace("right", "view", item.id)}
            >
              {t(item.label)}
            </button>
          )}
        </For>
        <IconButton
          label={t("notes.aside.close")}
          class="naside__close"
          onClick={() => setWorkspace("right", "open", false)}
        >
          <IconX size={11} />
        </IconButton>
      </div>

      <div class="naside__body">
        <Switch>
          <Match when={view() === "backlinks"}>
            <BacklinksPane />
          </Match>
          <Match when={view() === "outgoing"}>
            <OutgoingPane />
          </Match>
          <Match when={view() === "outline"}>
            <OutlinePane />
          </Match>
          <Match when={view() === "props"}>
            <PropsPane />
          </Match>
        </Switch>
      </div>
    </aside>
  );
}

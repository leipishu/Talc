import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { MODE_IDS } from "../../app/modes/types";
import { workspaceKey, workspaces, type WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconPlus } from "../icons";
import type { LauncherActions } from "./actions";
import { ago, createLabel, docOf, openLabel } from "./data";
import type { LauncherState } from "./state";

/** 卡片内部只负责内容；外框、尺寸与编辑按钮由 Board 统一提供。 */

export function ContinueBody(props: {
  entry: WorkspaceEntry;
  h: number;
  onOpen: () => void;
  onOpenEntry: (entry: WorkspaceEntry) => void;
}) {
  const mode = () => MODES[props.entry.mode];
  // 大卡展示最近一个仓库；其余按最近使用排在前面的最多补四个小入口。
  const recents = () =>
    [...workspaces()]
      .filter((row) => workspaceKey(row) !== workspaceKey(props.entry))
      .sort((a, b) => b.lastUsed - a.lastUsed)
      .slice(0, 4);
  return (
    <>
      <div class="wcard__top">
        <span class="wcard__mode">
          <Dynamic component={mode().icon} size={13} />
          {mode().label}
        </span>
        <span class="wcard__time">{ago(props.entry.lastUsed)}</span>
      </div>
      <div class="wcard__name wcard__name--lg">{props.entry.name}</div>
      <div class="wcard__path">{props.entry.root}</div>
      <Show when={props.h > 1 && props.entry.lastDoc}>
        <div class="wcard__doc">{docOf(props.entry)}</div>
      </Show>
      <div class="wcard__foot">
        <div class="wcard__recents">
          <For each={recents()}>
            {(row) => (
              <button class="wcard__recent" title={row.name} onClick={() => props.onOpenEntry(row)}>
                <Dynamic component={MODES[row.mode].icon} size={12} />
                <span class="wcard__recent-name">{row.name}</span>
              </button>
            )}
          </For>
        </div>
        <button class="ws-cta" onClick={props.onOpen}>
          {t("launcher.resume")}
        </button>
      </div>
    </>
  );
}

export function ContinueEmptyBody() {
  return (
    <>
      <div class="wcard__top">
        <span class="wcard__title">{t("launcher.resume")}</span>
      </div>
      <p class="continue__empty">{t("launcher.noRecent")}</p>
    </>
  );
}

export function QuickBody(props: { actions: LauncherActions; h: number }) {
  return (
    <>
      <div class="wcard__top">
        <span class="wcard__title">{t("launcher.quick")}</span>
      </div>
      <Show when={props.h > 1}>
        <p class="quick__body">{t("launcher.quickBody")}</p>
      </Show>
      <button class="quick__go" onClick={props.actions.newBlank}>
        <IconPlus size={13} />
        {t("launcher.startWriting")}
      </button>
    </>
  );
}

export function OpenBody(props: { actions: LauncherActions }) {
  return (
    <>
      <div class="wcard__top">
        <span class="wcard__title">{t("launcher.open")}</span>
      </div>
      <For each={MODE_IDS}>
        {(id) => (
          <button class="ocard" onClick={() => props.actions.pick(id)}>
            <span class="ocard__icon">
              <Dynamic component={MODES[id].icon} size={14} />
            </span>
            <span class="ocard__label">{MODES[id].label}</span>
            <span class="ocard__action">{openLabel(id)}</span>
          </button>
        )}
      </For>
    </>
  );
}

/** 「新建」卡：三行全是新建，与「打开」卡同一副骨架——一行一个模式，
 *  右边写清楚这一行到底建什么。 */
export function CreateBody(props: { actions: LauncherActions }) {
  return (
    <>
      <div class="wcard__top">
        <span class="wcard__title">{t("launcher.newProject")}</span>
      </div>
      <For each={MODE_IDS}>
        {(id) => (
          <button class="ocard" onClick={() => props.actions.create(id)}>
            <span class="ocard__icon">
              <Dynamic component={MODES[id].icon} size={14} />
            </span>
            <span class="ocard__label">{MODES[id].label}</span>
            <span class="ocard__action">{createLabel(id)}</span>
          </button>
        )}
      </For>
    </>
  );
}

export function FavoritesBody(props: { actions: LauncherActions }) {
  const pinned = () =>
    [...workspaces()]
      .filter((entry) => entry.pinned)
      .sort((a, b) => b.lastUsed - a.lastUsed)
      .slice(0, 4);
  return (
    <>
      <div class="wcard__top">
        <span class="wcard__title">{t("launcher.favorites")}</span>
        <span class="wcard__count">{pinned().length}</span>
      </div>
      <Show
        when={pinned().length > 0}
        fallback={<p class="fav__empty">{t("launcher.favoritesEmpty")}</p>}
      >
        <For each={pinned()}>
          {(entry) => (
            <button class="fav__row" onClick={() => props.actions.open(entry)}>
              <span class="fav__icon">
                <Dynamic component={MODES[entry.mode].icon} size={13} />
              </span>
              <span class="fav__name">{entry.name}</span>
              <span class="fav__time">{ago(entry.lastUsed)}</span>
            </button>
          )}
        </For>
      </Show>
    </>
  );
}

export function EmptyBody(props: { state: LauncherState }) {
  const filtered = () => Boolean(props.state.query()) || props.state.filter() !== "all";
  return (
    <>
      <p class="empty__text">{filtered() ? t("launcher.empty") : t("launcher.emptyAll")}</p>
      <Show when={filtered()}>
        <button class="empty__clear" onClick={props.state.clearFilters}>
          {t("launcher.clear")}
        </button>
      </Show>
    </>
  );
}

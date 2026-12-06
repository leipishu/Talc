import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { MODE_IDS } from "../../app/modes/types";
import { workspaces, type WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconBookmark, IconPlus } from "../icons";
import type { LauncherActions } from "./actions";
import { ago, docOf, metaOf, openLabel, tabsOf } from "./data";
import type { LauncherState } from "./state";

/** 卡片内部只负责内容；外框、尺寸与编辑按钮由 Board 统一提供。 */

export function ContinueBody(props: { entry: WorkspaceEntry; h: number }) {
  const mode = () => MODES[props.entry.mode];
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
        <span class="wcard__meta">{tabsOf(props.entry)}</span>
        <span class="ws-cta">{t("launcher.resume")}</span>
      </div>
    </>
  );
}

export function WorkspaceBody(props: { entry: WorkspaceEntry; h: number }) {
  return (
    <>
      <div class="wcard__top">
        <span class="wcard__mode">
          <Dynamic component={MODES[props.entry.mode].icon} size={13} />
          {MODES[props.entry.mode].label}
        </span>
      </div>
      <div class="wcard__name">
        <Show when={props.entry.pinned}>
          <span class="wcard__pin">
            <IconBookmark size={12} />
          </span>
        </Show>
        {props.entry.name}
      </div>
      <Show when={props.h > 1}>
        <div class="wcard__path">{props.entry.root}</div>
      </Show>
      <Show when={props.h > 1 && props.entry.lastDoc}>
        <div class="wcard__doc">{docOf(props.entry)}</div>
      </Show>
      <div class="wcard__foot">
        <span class="wcard__meta">{metaOf(props.entry)}</span>
      </div>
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
      <button class="ocard ocard--new" onClick={props.actions.newBlank}>
        <IconPlus size={12} />
        {t("launcher.newDoc")}
      </button>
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

export function ShortcutBody() {
  return (
    <>
      <div class="wcard__top">
        <span class="wcard__title">{t("launcher.shortcuts")}</span>
      </div>
      <div class="launcher__key">
        {t("launcher.palette")}
        <span>
          <kbd>Ctrl</kbd>
          <kbd>K</kbd>
        </span>
      </div>
      <div class="launcher__key">
        {t("cmd.openFile")}
        <span>
          <kbd>Ctrl</kbd>
          <kbd>O</kbd>
        </span>
      </div>
      <div class="launcher__key">
        {t("cmd.openFolder")}
        <span>
          <kbd>Ctrl</kbd>
          <kbd>Shift</kbd>
          <kbd>O</kbd>
        </span>
      </div>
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

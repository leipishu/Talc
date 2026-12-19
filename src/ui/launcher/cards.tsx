import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { MODE_IDS } from "../../app/modes/types";
import { workspaceKey, workspaces, type WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconPlus } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { ago, createLabel, docOf, openLabel } from "./data";
import type { LauncherState } from "./state";

/** 模块内容：继续写、时钟、快速开始、单一入口、新建、打开、收藏、日历。 */

export function ContinueBody(props: {
  entry: WorkspaceEntry;
  h: number;
  onOpen: () => void;
  onOpenEntry: (entry: WorkspaceEntry) => void;
}) {
  const mode = () => MODES[props.entry.mode];
  const recents = () =>
    [...workspaces()]
      .filter((row) => workspaceKey(row) !== workspaceKey(props.entry))
      .sort((a, b) => b.lastUsed - a.lastUsed)
      .slice(0, 4);
  return (
    <>
      <div class="wtb-mod__head">
        <span class="wtb-eyebrow">
          <Dynamic component={mode().icon} size={13} />
          {mode().label}
        </span>
        <span class="wtb-mod__meta">{ago(props.entry.lastUsed)}</span>
      </div>
      <div class="wtb-mod__name">{props.entry.name}</div>
      <div class="wcard__path">{props.entry.root}</div>
      <Show when={props.h > 1 && props.entry.lastDoc}>
        <div class="wcard__path">{docOf(props.entry)}</div>
      </Show>
      <div class="wtb-mod__foot">
        <div class="wtb-mod__links">
          <For each={recents()}>
            {(row) => (
              <button
                class="ui-hit wtb-mod__link"
                title={row.name}
                onClick={() => props.onOpenEntry(row)}
              >
                <Dynamic component={MODES[row.mode].icon} size={12} />
                <span>{row.name}</span>
              </button>
            )}
          </For>
        </div>
        <Button size="sm" tone="accent" appearance="soft" onClick={props.onOpen}>
          {t("launcher.resume")}
        </Button>
      </div>
    </>
  );
}

export function ContinueEmptyBody() {
  return (
    <>
      <div class="wtb-mod__head">
        <span class="wcard__title">{t("launcher.resume")}</span>
      </div>
      <p class="single__hint">{t("launcher.noRecent")}</p>
    </>
  );
}

export function QuickBody(props: { actions: LauncherActions; h: number }) {
  return (
    <>
      <div class="wtb-mod__head">
        <span class="wcard__title">{t("launcher.quick")}</span>
      </div>
      <Show when={props.h > 1}>
        <p class="single__hint">{t("launcher.quickBody")}</p>
      </Show>
      <div class="wtb-mod__foot">
        <Button
          size="sm"
          tone="accent"
          appearance="soft"
          icon={<IconPlus size={12} />}
          onClick={props.actions.newBlank}
        >
          {t("launcher.startWriting")}
        </Button>
      </div>
    </>
  );
}

function ModeActions(props: { actions: LauncherActions; kind: "open" | "create" }) {
  return (
    <div>
      <For each={MODE_IDS}>
        {(id) => (
          <button
            class="ocard"
            onClick={() =>
              props.kind === "open" ? props.actions.pick(id) : props.actions.create(id)
            }
          >
            <span class="ocard__icon">
              <Dynamic component={MODES[id].icon} size={14} />
            </span>
            <span class="ocard__label">{MODES[id].label}</span>
            <span class="ocard__action">
              {props.kind === "open" ? openLabel(id) : createLabel(id)}
            </span>
          </button>
        )}
      </For>
    </div>
  );
}

export function OpenBody(props: { actions: LauncherActions }) {
  return (
    <>
      <div class="wtb-mod__head">
        <span class="wcard__title">{t("launcher.open")}</span>
      </div>
      <ModeActions actions={props.actions} kind="open" />
    </>
  );
}

export function CreateBody(props: { actions: LauncherActions }) {
  return (
    <>
      <div class="wtb-mod__head">
        <span class="wcard__title">{t("launcher.newProject")}</span>
      </div>
      <ModeActions actions={props.actions} kind="create" />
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
      <div class="wtb-mod__head">
        <span class="wcard__title">{t("launcher.favorites")}</span>
        <span class="wtb-mod__meta">{pinned().length}</span>
      </div>
      <Show
        when={pinned().length > 0}
        fallback={<p class="single__hint">{t("launcher.favoritesEmpty")}</p>}
      >
        <div>
          <For each={pinned()}>
            {(entry) => (
              <button class="ocard" onClick={() => props.actions.open(entry)}>
                <span class="ocard__icon">
                  <Dynamic component={MODES[entry.mode].icon} size={14} />
                </span>
                <span class="ocard__label">{entry.name}</span>
                <span class="ocard__action">{ago(entry.lastUsed)}</span>
              </button>
            )}
          </For>
        </div>
      </Show>
    </>
  );
}

export function EmptyBody(props: { state: LauncherState }) {
  const filtered = () => Boolean(props.state.query()) || props.state.filter() !== "all";
  return (
    <>
      <p class="wtb-empty__text">{filtered() ? t("launcher.empty") : t("launcher.emptyAll")}</p>
      <Show when={filtered()}>
        <button class="ui-hit wtb-empty__clear" onClick={props.state.clearFilters}>
          {t("launcher.clear")}
        </button>
      </Show>
    </>
  );
}

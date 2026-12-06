import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { MODE_IDS } from "../../app/modes/types";
import { workspaceKey } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconPlus } from "../icons";
import type { LauncherActions } from "./actions";
import { FilterChips } from "./chips";
import { ago, openLabel } from "./data";
import { ContinueRow, EntryRow } from "./rows";
import type { LauncherState } from "./state";

function EmptyState(props: { state: LauncherState }) {
  const state = props.state;
  return (
    <div class="launcher__empty">
      <p>
        {state.query() || state.filter() !== "all" ? t("launcher.empty") : t("launcher.emptyAll")}
      </p>
      <Show when={state.query() || state.filter() !== "all"}>
        <button onClick={state.clearFilters}>{t("launcher.clear")}</button>
      </Show>
    </div>
  );
}

function RecentPanel(props: { state: LauncherState; actions: LauncherActions }) {
  const state = props.state;
  const actions = props.actions;
  return (
    <section class="launcher__recent">
      <header class="launcher__head">
        <h2>{t("launcher.recent")}</h2>
        <span class="launcher__count">{state.order().length}</span>
        <FilterChips state={state} />
      </header>

      <div class="launcher__rows">
        <Show when={state.order().length > 0} fallback={<EmptyState state={state} />}>
          <Show when={state.showLatest() ? state.latest() : null}>
            {(entry) => (
              <ContinueRow
                entry={entry()}
                selected={state.selected() === workspaceKey(entry())}
                onOpen={() => actions.open(entry())}
              />
            )}
          </Show>
          <For each={state.rest()}>
            {(entry) => (
              <EntryRow
                entry={entry}
                selected={state.selected() === workspaceKey(entry)}
                onOpen={() => actions.open(entry)}
                onPin={() => actions.pin(entry)}
                onRemove={() => actions.remove(entry)}
              />
            )}
          </For>
        </Show>
      </div>

      <p class="launcher__keep">{t("launcher.keep")}</p>
    </section>
  );
}

function ShortcutKeys() {
  return (
    <div class="launcher__keys">
      <h3>{t("launcher.shortcuts")}</h3>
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
    </div>
  );
}

function OpenPanel(props: { actions: LauncherActions }) {
  return (
    <aside class="launcher__open">
      <div class="launcher__open-head">
        <h2>{t("launcher.open")}</h2>
      </div>
      <p class="launcher__open-hint">{t("launcher.hint")}</p>

      <For each={MODE_IDS}>
        {(id) => (
          <button class="open-row" onClick={() => props.actions.pick(id)}>
            <span class="open-row__icon">
              <Dynamic component={MODES[id].icon} size={14} />
            </span>
            <span class="open-row__text">
              <span class="open-row__name">{MODES[id].label}</span>
              <span class="open-row__last">
                <Show when={props.actions.latestOfMode(id)} fallback={t("launcher.never")}>
                  {(entry) =>
                    t("launcher.lastUsed", {
                      name: entry().name,
                      time: ago(entry().lastUsed),
                    })
                  }
                </Show>
              </span>
            </span>
            <span class="launcher__ghost">{openLabel(id)}</span>
          </button>
        )}
      </For>

      <div class="launcher__open-foot">
        <button class="launcher__new" onClick={props.actions.newBlank}>
          <IconPlus size={12} />
          {t("launcher.newDoc")}
        </button>
      </div>

      <ShortcutKeys />
    </aside>
  );
}

/** 极简列表：一列名字 + 右侧打开栏，仓库多时扫得更快。 */
export function ListPanel(props: { state: LauncherState; actions: LauncherActions }) {
  return (
    <div class="launcher__sheet">
      <div class="launcher__split">
        <RecentPanel state={props.state} actions={props.actions} />
        <OpenPanel actions={props.actions} />
      </div>
    </div>
  );
}

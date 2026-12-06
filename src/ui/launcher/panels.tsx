import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import { MODE_IDS } from "../../app/modes/types";
import { pickWorkspace } from "../../app/openWorkspace";
import { workspaceKey } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconPlus, IconSearch } from "../icons";
import type { LauncherActions } from "./actions";
import { FILTERS, ago, greeting, openLabel, today } from "./data";
import { ContinueRow, EntryRow } from "./rows";
import type { LauncherState } from "./state";

export function Hero(props: { state: LauncherState; onRef: (el: HTMLInputElement) => void }) {
  return (
    <header class="launcher__hero">
      <div>
        <h1 class="launcher__greet">{greeting()}</h1>
        <p class="launcher__date">{today()}</p>
      </div>
      <label class="launcher__search">
        <IconSearch size={13} />
        <input
          ref={(el) => props.onRef(el)}
          type="text"
          placeholder={t("launcher.search")}
          value={props.state.query()}
          spellcheck={false}
          onInput={(event) => {
            props.state.setQuery(event.currentTarget.value);
            props.state.setSelected(null);
          }}
        />
      </label>
    </header>
  );
}

function FilterChips(props: { state: LauncherState }) {
  const state = props.state;
  return (
    <div class="launcher__chips">
      <For each={FILTERS}>
        {(id) => (
          <button
            class="launcher__chip"
            classList={{ "is-on": state.filter() === id }}
            onClick={() => {
              state.setFilter(id);
              state.setSelected(null);
            }}
          >
            {id === "all" ? t("launcher.all") : MODES[id].label}
            <em>{state.counts()[id]}</em>
          </button>
        )}
      </For>
    </div>
  );
}

function EmptyState(props: { state: LauncherState }) {
  const state = props.state;
  return (
    <div class="launcher__empty">
      <p>
        {state.query() || state.filter() !== "all" ? t("launcher.empty") : t("launcher.emptyAll")}
      </p>
      <Show when={state.query() || state.filter() !== "all"}>
        <button
          onClick={() => {
            state.setQuery("");
            state.setFilter("all");
            state.setSelected(null);
          }}
        >
          {t("launcher.clear")}
        </button>
      </Show>
    </div>
  );
}

export function RecentPanel(props: { state: LauncherState; actions: LauncherActions }) {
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

export function OpenPanel(props: { actions: LauncherActions }) {
  return (
    <aside class="launcher__open">
      <div class="launcher__open-head">
        <h2>{t("launcher.open")}</h2>
      </div>
      <p class="launcher__open-hint">{t("launcher.hint")}</p>

      <For each={MODE_IDS}>
        {(id) => (
          <button class="open-row" onClick={() => void pickWorkspace(id)}>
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

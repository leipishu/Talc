import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import type { WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconBookmark, IconX } from "../icons";
import { ago, docOf, metaOf } from "./data";
import { IconStar } from "./star";

/** 继续上次：列表第一行，书脊 + 底色 + 主按钮，与普通行共用同一套网格。 */
export function ContinueRow(props: {
  entry: WorkspaceEntry;
  selected: boolean;
  onOpen: () => void;
}) {
  const mode = () => MODES[props.entry.mode];
  return (
    <div
      class="ws-row ws-row--continue"
      classList={{ "is-sel": props.selected }}
      role="button"
      tabIndex={0}
      title={props.entry.root}
      onClick={props.onOpen}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          props.onOpen();
        }
      }}
    >
      <span class="ws-row__spine" />
      <span class="ws-row__text">
        <span class="ws-row__name">
          <Show when={props.entry.pinned}>
            <span class="ws-row__pin">
              <IconBookmark size={12} />
            </span>
          </Show>
          {props.entry.name}
        </span>
        <span class="ws-row__label">
          <Dynamic component={mode().icon} size={12} />
          {mode().label}
          <span class="ws-row__doc">{docOf(props.entry)}</span>
        </span>
      </span>
      <span class="ws-row__side">
        <span class="ws-row__time">{ago(props.entry.lastUsed)}</span>
        <span class="ws-cta">{t("launcher.resume")}</span>
      </span>
    </div>
  );
}

export function RowActions(props: {
  entry: WorkspaceEntry;
  onPin: () => void;
  onRemove: () => void;
}) {
  return (
    <span class="ws-row__acts">
      <button
        class="ws-act ui-hit"
        classList={{ "is-on": props.entry.pinned }}
        title={props.entry.pinned ? t("launcher.unpin") : t("launcher.pin")}
        onClick={(event) => {
          event.stopPropagation();
          props.onPin();
        }}
      >
        <IconStar size={12} />
      </button>
      <button
        class="ws-act ui-hit"
        title={t("launcher.remove")}
        onClick={(event) => {
          event.stopPropagation();
          props.onRemove();
        }}
      >
        <IconX size={11} />
      </button>
    </span>
  );
}

export function EntryRow(props: {
  entry: WorkspaceEntry;
  selected: boolean;
  onOpen: () => void;
  onPin: () => void;
  onRemove: () => void;
}) {
  return (
    <div
      class="ws-row"
      classList={{ "is-sel": props.selected }}
      role="button"
      tabIndex={0}
      title={props.entry.root}
      onClick={props.onOpen}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          props.onOpen();
        }
      }}
    >
      <span class="ws-row__text">
        <span class="ws-row__name">
          <Show when={props.entry.pinned}>
            <span class="ws-row__pin">
              <IconBookmark size={12} />
            </span>
          </Show>
          {props.entry.name}
        </span>
        <span class="ws-row__path">{props.entry.root}</span>
      </span>
      <span class="ws-row__side">
        <span class="ws-row__meta">{metaOf(props.entry)}</span>
        <RowActions entry={props.entry} onPin={props.onPin} onRemove={props.onRemove} />
      </span>
    </div>
  );
}

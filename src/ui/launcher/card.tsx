import { Show } from "solid-js";
import { workspaces } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconResize, IconX } from "../icons";
import type { LauncherActions } from "./actions";
import { CalendarBody } from "./calendar";
import {
  ContinueBody,
  FavoritesBody,
  OpenBody,
  QuickBody,
  ShortcutBody,
  WorkspaceBody,
} from "./cards";
import { HeatmapBody } from "./heatmap";
import { widgetDef, wsCardId, type CardLayout } from "./layout";
import type { LauncherState } from "./state";
import { ClockBody } from "./widgets";

function contentFor(item: CardLayout, state: LauncherState, actions: LauncherActions) {
  const id = item.id;
  if (id === "continue") {
    const last = state.latest();
    return last ? <ContinueBody entry={last} h={item.h} /> : null;
  }
  if (id.startsWith("ws:")) {
    const entry = workspaces().find((row) => wsCardId(row) === id);
    return entry ? <WorkspaceBody entry={entry} h={item.h} /> : null;
  }
  if (id === "quick") return <QuickBody actions={actions} h={item.h} />;
  if (id === "open") return <OpenBody actions={actions} />;
  if (id === "favorites") return <FavoritesBody actions={actions} />;
  if (id === "shortcuts") return <ShortcutBody />;
  if (id === "calendar") return <CalendarBody />;
  if (id === "clock") return <ClockBody />;
  if (id === "heatmap") return <HeatmapBody actions={actions} w={item.w} />;
  return null;
}

function CardEdit(props: { removable: boolean; onResize: () => void; onRemove: () => void }) {
  return (
    <span class="wcard__edit">
      <button
        class="ws-act"
        title={t("launcher.resize")}
        onClick={(event) => {
          event.stopPropagation();
          props.onResize();
        }}
      >
        <IconResize size={12} />
      </button>
      <Show when={props.removable}>
        <button
          class="ws-act ws-act--danger"
          title={t("launcher.removeCard")}
          onClick={(event) => {
            event.stopPropagation();
            props.onRemove();
          }}
        >
          <IconX size={12} />
        </button>
      </Show>
    </span>
  );
}

export function Card(props: {
  item: CardLayout;
  state: LauncherState;
  actions: LauncherActions;
  onResize: () => void;
  onRemove: () => void;
}) {
  const target = () => {
    if (props.item.id === "continue") return props.state.latest();
    if (!props.item.id.startsWith("ws:")) return null;
    return workspaces().find((row) => wsCardId(row) === props.item.id) ?? null;
  };
  const openable = () => Boolean(target());
  const open = () => {
    const entry = target();
    if (entry) props.actions.open(entry);
  };

  return (
    <div
      class="wcard"
      data-kind={props.item.id}
      data-size={`${props.item.w}x${props.item.h}`}
      style={`--w:${props.item.w};--h:${props.item.h}`}
    >
      <div
        class="wcard__body"
        role={openable() ? "button" : undefined}
        tabIndex={openable() ? 0 : undefined}
        onClick={open}
        onKeyDown={(event) => {
          if (!openable() || event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            open();
          }
        }}
      >
        {contentFor(props.item, props.state, props.actions)}
      </div>
      <CardEdit
        removable={Boolean(widgetDef(props.item.id))}
        onResize={props.onResize}
        onRemove={props.onRemove}
      />
    </div>
  );
}

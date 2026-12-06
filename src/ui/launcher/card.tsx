import type { JSX } from "solid-js";
import { workspaces } from "../../app/workspaces";
import { t } from "../../i18n";
import { openCustomMenu } from "../shell/menu";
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
import { CommitsHeatmap, WritingHeatmap } from "./heatmap";
import { sizesFor, widgetDef, wsCardId, type CardLayout } from "./layout";
import type { LauncherState } from "./state";
import { ClockBody } from "./widgets";

/** 卡片内容：预览与正式卡片共用。 */
export function contentFor(item: CardLayout, state: LauncherState, actions: LauncherActions) {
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
  if (id === "writing") return <WritingHeatmap w={item.w} />;
  if (id === "commits") return <CommitsHeatmap actions={actions} w={item.w} />;
  return null;
}

function titleOf(item: CardLayout): string {
  if (item.id === "continue") return t("launcher.resume");
  if (item.id.startsWith("ws:")) {
    const entry = workspaces().find((row) => wsCardId(row) === item.id);
    return entry?.name ?? item.id;
  }
  return widgetDef(item.id)?.title() ?? item.id;
}

function CardFrame(props: {
  item: CardLayout;
  editing: boolean;
  dragging: boolean;
  openable: boolean;
  onOpen: () => void;
  onMenu: (event: MouseEvent) => void;
  onDragStart: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
  children: JSX.Element;
}) {
  return (
    <div
      class="wcard"
      classList={{ "is-editing": props.editing, "is-dragging": props.dragging }}
      data-kind={props.item.id}
      data-size={`${props.item.w}x${props.item.h}`}
      style={`--w:${props.item.w};--h:${props.item.h}`}
      draggable={props.editing}
      onContextMenu={props.onMenu}
      onDragStart={(event) => {
        if (!props.editing) return;
        event.dataTransfer?.setData("text/plain", props.item.id);
        props.onDragStart();
      }}
      onDragOver={(event) => {
        if (props.editing) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!props.editing) return;
        event.preventDefault();
        props.onDrop();
      }}
      onDragEnd={props.onDragEnd}
    >
      <div
        class="wcard__body"
        role={props.openable && !props.editing ? "button" : undefined}
        tabIndex={props.openable && !props.editing ? 0 : undefined}
        onClick={() => {
          if (!props.editing) props.onOpen();
        }}
        onKeyDown={(event) => {
          if (!props.openable || props.editing || event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            props.onOpen();
          }
        }}
      >
        {props.children}
      </div>
    </div>
  );
}

export function Card(props: {
  item: CardLayout;
  state: LauncherState;
  actions: LauncherActions;
  editing: boolean;
  dragging: boolean;
  onSize: (w: number, h: number) => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
}) {
  const target = () => {
    if (props.item.id === "continue") return props.state.latest();
    if (!props.item.id.startsWith("ws:")) return null;
    return workspaces().find((row) => wsCardId(row) === props.item.id) ?? null;
  };
  const open = () => {
    const entry = target();
    if (entry) props.actions.open(entry);
  };
  const menu = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    openCustomMenu({
      x: event.clientX,
      y: event.clientY,
      title: titleOf(props.item),
      items: [
        ...sizesFor(props.item.id).map(([w, h]) => ({
          label: `${w} × ${h}`,
          run: () => props.onSize(w, h),
        })),
        { label: t("launcher.deleteCard"), danger: true, run: props.onRemove },
      ],
    });
  };

  return (
    <CardFrame
      item={props.item}
      editing={props.editing}
      dragging={props.dragging}
      openable={Boolean(target())}
      onOpen={open}
      onMenu={menu}
      onDragStart={props.onDragStart}
      onDrop={props.onDrop}
      onDragEnd={props.onDragEnd}
    >
      {contentFor(props.item, props.state, props.actions)}
    </CardFrame>
  );
}

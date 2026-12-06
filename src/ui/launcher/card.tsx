import type { JSX } from "solid-js";
import { workspaces } from "../../app/workspaces";
import { t } from "../../i18n";
import { openCustomMenu, type MenuItem } from "../shell/menu";
import type { LauncherActions } from "./actions";
import { CalendarBody } from "./calendar";
import {
  ContinueBody,
  ContinueEmptyBody,
  FavoritesBody,
  OpenBody,
  QuickBody,
  WorkspaceBody,
} from "./cards";
import { sizesFor, widgetDef, wsCardId, type CardLayout } from "./layout";
import { SingleBody } from "./single-card";
import type { LauncherState } from "./state";
import { ClockBody } from "./widgets";

/** 卡片内容：预览与正式卡片共用。 */
export function contentFor(item: CardLayout, state: LauncherState, actions: LauncherActions) {
  const id = item.id;
  if (id === "continue") {
    const last = state.latest();
    return last ? (
      <ContinueBody entry={last} h={item.h} onOpen={() => actions.open(last)} />
    ) : (
      <ContinueEmptyBody />
    );
  }
  if (id.startsWith("ws:")) {
    const entry = workspaces().find((row) => wsCardId(row) === id);
    return entry ? <WorkspaceBody entry={entry} h={item.h} /> : null;
  }
  if (id === "single-note") return <SingleBody kind="note" actions={actions} />;
  if (id === "single-blog") return <SingleBody kind="blog" actions={actions} />;
  if (id === "quick") return <QuickBody actions={actions} h={item.h} />;
  if (id === "open") return <OpenBody actions={actions} />;
  if (id === "favorites") return <FavoritesBody actions={actions} />;
  if (id === "calendar") return <CalendarBody />;
  if (id === "clock") return <ClockBody />;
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
  onDragStart: (event: PointerEvent) => void;
  children: JSX.Element;
}) {
  return (
    <div
      class="wcard"
      classList={{ "is-editing": props.editing, "is-dragging": props.dragging }}
      data-kind={props.item.id}
      data-card-id={props.item.id}
      data-size={`${props.item.w}x${props.item.h}`}
      style={`grid-column:${props.item.x + 1} / span ${props.item.w};grid-row:${props.item.y + 1} / span ${props.item.h}`}
      onContextMenu={props.onMenu}
      onPointerDown={(event) => {
        if (props.editing) props.onDragStart(event);
      }}
    >
      <div
        class="wcard__body"
        role={props.openable && !props.editing ? "button" : undefined}
        tabIndex={props.openable && !props.editing ? 0 : undefined}
        onClick={() => {
          if (!props.editing && props.openable) props.onOpen();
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

function menuItems(
  item: CardLayout,
  actions: LauncherActions,
  onSize: (w: number, h: number) => void,
  onRemove: () => void,
): MenuItem[] {
  const items: MenuItem[] = sizesFor(item.id).map(([w, h]) => ({
    label: `${w} × ${h}`,
    run: () => onSize(w, h),
  }));
  if (item.id === "single-note") {
    items.push({ label: t("launcher.changeFolder"), run: () => void actions.pickSingle("note") });
  }
  if (item.id === "single-blog") {
    items.push({ label: t("launcher.changeFolder"), run: () => void actions.pickSingle("blog") });
  }
  items.push({ label: t("launcher.deleteCard"), danger: true, run: onRemove });
  return items;
}

export function Card(props: {
  item: CardLayout;
  state: LauncherState;
  actions: LauncherActions;
  editing: boolean;
  dragging: boolean;
  onSize: (w: number, h: number) => void;
  onRemove: () => void;
  onDragStart: (event: PointerEvent, title: string) => void;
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
      items: menuItems(props.item, props.actions, props.onSize, props.onRemove),
    });
  };

  return (
    <CardFrame
      item={props.item}
      editing={props.editing}
      dragging={props.dragging}
      openable={Boolean(target()) && props.item.id !== "continue"}
      onOpen={open}
      onMenu={menu}
      onDragStart={(event) => props.onDragStart(event, titleOf(props.item))}
    >
      {contentFor(props.item, props.state, props.actions)}
    </CardFrame>
  );
}

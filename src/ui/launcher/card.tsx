import type { JSX } from "solid-js";
import { t } from "../../i18n";
import { openCustomMenu, type MenuItem } from "../shell/menu";
import type { LauncherActions } from "./actions";
import { CalendarBody } from "./calendar";
import {
  ContinueBody,
  ContinueEmptyBody,
  CreateBody,
  FavoritesBody,
  OpenBody,
  QuickBody,
} from "./cards";
import { sizesFor, widgetDef, type CardLayout } from "./layout";
import { SingleBody } from "./single-card";
import type { LauncherState } from "./state";
import { ClockBody } from "./widgets";

/** 模块内容：正式模块与添加弹窗的预览共用。 */
export function contentFor(item: CardLayout, state: LauncherState, actions: LauncherActions) {
  const id = item.id;
  if (id === "continue") {
    const last = state.latest();
    return last ? (
      <ContinueBody
        entry={last}
        h={item.h}
        onOpen={() => actions.open(last)}
        onOpenEntry={actions.open}
      />
    ) : (
      <ContinueEmptyBody />
    );
  }
  if (id === "single-note") return <SingleBody kind="note" actions={actions} />;
  if (id === "single-blog") return <SingleBody kind="blog" actions={actions} />;
  if (id === "quick") return <QuickBody actions={actions} h={item.h} />;
  if (id === "create") return <CreateBody actions={actions} />;
  if (id === "open") return <OpenBody actions={actions} />;
  if (id === "favorites") return <FavoritesBody actions={actions} />;
  if (id === "calendar") return <CalendarBody />;
  if (id === "clock") return <ClockBody />;
  return null;
}

function titleOf(item: CardLayout): string {
  if (item.id === "continue") return t("launcher.resume");
  return widgetDef(item.id)?.title() ?? item.id;
}

function ModuleFrame(props: {
  item: CardLayout;
  editing: boolean;
  dragging: boolean;
  onMenu: (event: MouseEvent) => void;
  onDragStart: (event: PointerEvent) => void;
  children: JSX.Element;
}) {
  return (
    <article
      class="wtb-mod"
      classList={{ "is-editing": props.editing, "is-dragging": props.dragging }}
      data-kind={props.item.id}
      data-widget-id={props.item.id}
      data-size={`${props.item.w}x${props.item.h}`}
      style={`grid-column:${props.item.x + 1} / span ${props.item.w};grid-row:${props.item.y + 1} / span ${props.item.h}`}
      onContextMenu={props.onMenu}
      onPointerDown={(event) => {
        if (props.editing) props.onDragStart(event);
      }}
    >
      <div class="wtb-mod__body">{props.children}</div>
    </article>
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

/** 一个可拖拽、可改尺寸的工作台模块：共享纸面与细线，不再套旧的圆角卡片。 */
export function WidgetModule(props: {
  item: CardLayout;
  state: LauncherState;
  actions: LauncherActions;
  editing: boolean;
  dragging: boolean;
  onSize: (w: number, h: number) => void;
  onRemove: () => void;
  onDragStart: (event: PointerEvent, title: string) => void;
}) {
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
    <ModuleFrame
      item={props.item}
      editing={props.editing}
      dragging={props.dragging}
      onMenu={menu}
      onDragStart={(event) => props.onDragStart(event, titleOf(props.item))}
    >
      {contentFor(props.item, props.state, props.actions)}
    </ModuleFrame>
  );
}

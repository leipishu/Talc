import { For, Show, createMemo, createSignal } from "solid-js";
import type { LauncherActions } from "./actions";
import { WidgetModule } from "./card";
import { EmptyBody } from "./cards";
import { createCardDrag } from "./drag";
import { animateLayout } from "./flip";
import {
  WIDGETS,
  addWidget,
  defaultLayout,
  placeAt,
  readLayout,
  reconcile,
  withSize,
  writeLayout,
  type CardLayout,
} from "./layout";
import type { LauncherState } from "./state";

/** 布局状态：读存储、跟上模块定义、保存改动。 */
export function useBoardLayout() {
  const [layout, setLayout] = createSignal<CardLayout[] | null>(readLayout());
  const items = createMemo(() => reconcile(layout() ?? defaultLayout()));
  const save = (next: CardLayout[]) => {
    setLayout(next);
    writeLayout(next);
  };
  const add = (id: string) => save(addWidget(items(), id));
  const remove = (id: string) => save(items().filter((item) => item.id !== id));
  const setSize = (id: string, w: number, h: number) => save(withSize(items(), id, w, h));
  const place = (id: string, x: number, y: number) => save(placeAt(items(), id, x, y));
  const available = createMemo(() =>
    WIDGETS.filter((widget) => !items().some((item) => item.id === widget.id)),
  );
  return {
    items,
    add,
    remove,
    setSize,
    place,
    available,
    reset: () => save(defaultLayout()),
  };
}

function removeModule(board: ReturnType<typeof useBoardLayout>, item: CardLayout): void {
  if (board.items().length <= 1) return;
  animateLayout(() => board.remove(item.id));
}

function Ghost(props: {
  ghost: { x: number; y: number; w: number; h: number; title: string } | null;
}) {
  return (
    <Show when={props.ghost}>
      {(g) => (
        <div
          class="dragghost"
          style={`left:${g().x}px;top:${g().y}px;width:${g().w}px;height:${g().h}px`}
        >
          {g().title}
        </div>
      )}
    </Show>
  );
}

/** 模块视图：四列细线网格，拖拽、改尺寸、右键菜单与增删都保留。 */
export function Board(props: {
  state: LauncherState;
  actions: LauncherActions;
  board: ReturnType<typeof useBoardLayout>;
  editing: boolean;
}) {
  const board = props.board;
  const drag = createCardDrag((id, x, y) => animateLayout(() => board.place(id, x, y)));
  const filtered = () => Boolean(props.state.query()) || props.state.filter() !== "all";
  const showEmpty = () => filtered() && props.state.order().length === 0;

  return (
    <div class="wtb-modules">
      <Show when={drag.slot()}>
        {(s) => (
          <div
            class="wtb-mod wtb-mod--slot"
            style={`grid-column:${s().x + 1} / span ${s().w};grid-row:${s().y + 1} / span ${s().h}`}
          />
        )}
      </Show>
      <Ghost ghost={drag.ghost()} />
      <Show when={showEmpty()}>
        <div class="wtb-mod" style="grid-column:1 / span 2;grid-row:1 / span 1">
          <div class="wtb-mod__body wtb-empty">
            <EmptyBody state={props.state} />
          </div>
        </div>
      </Show>
      <For each={board.items()}>
        {(item) => (
          <WidgetModule
            item={item}
            state={props.state}
            actions={props.actions}
            editing={props.editing}
            dragging={drag.ghost()?.id === item.id}
            onSize={(w, h) => animateLayout(() => board.setSize(item.id, w, h))}
            onRemove={() => removeModule(board, item)}
            onDragStart={(event, title) => drag.begin(event, item, title)}
          />
        )}
      </For>
    </div>
  );
}

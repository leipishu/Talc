import { For, Show, createMemo, createSignal } from "solid-js";
import { workspaces } from "../../app/workspaces";
import type { LauncherActions } from "./actions";
import { Card } from "./card";
import { EmptyBody } from "./cards";
import {
  WIDGETS,
  cycleSize,
  defaultLayout,
  readLayout,
  reconcile,
  widgetDef,
  wsCardId,
  writeLayout,
  type CardLayout,
} from "./layout";
import type { LauncherState } from "./state";

/** 布局状态：读存储、跟上历史、保存改动。 */
export function useBoardLayout() {
  const [layout, setLayout] = createSignal<CardLayout[] | null>(readLayout());
  const items = createMemo(() => reconcile(layout() ?? defaultLayout(workspaces()), workspaces()));
  const save = (next: CardLayout[]) => {
    setLayout(next);
    writeLayout(next);
  };
  const add = (id: string) => {
    const def = widgetDef(id);
    if (!def) return;
    save([...items(), { id, w: def.sizes[0][0], h: def.sizes[0][1] }]);
  };
  const remove = (id: string) => save(items().filter((item) => item.id !== id));
  const resize = (item: CardLayout) => {
    const [w, h] = cycleSize(item.id, item.w, item.h);
    save(items().map((row) => (row.id === item.id ? { ...row, w, h } : row)));
  };
  const resizeById = (id: string) => {
    const item = items().find((row) => row.id === id);
    if (item) resize(item);
  };
  const available = createMemo(() =>
    WIDGETS.filter((widget) => !items().some((item) => item.id === widget.id)),
  );
  const managed = createMemo(() => items().filter((item) => Boolean(widgetDef(item.id))));
  return {
    items,
    add,
    remove,
    resize,
    resizeById,
    available,
    managed,
    reset: () => save(defaultLayout(workspaces())),
  };
}

/** 卡片仪表盘：4 列网格，组件从右下角浮岛添加。 */
export function Board(props: {
  state: LauncherState;
  actions: LauncherActions;
  board: ReturnType<typeof useBoardLayout>;
}) {
  const board = props.board;

  const visible = createMemo(() => new Set(props.state.visible().map(wsCardId)));
  const cards = createMemo(() =>
    board.items().filter((item) => {
      if (item.id === "continue") return props.state.showLatest();
      if (item.id.startsWith("ws:")) return visible().has(item.id);
      return true;
    }),
  );
  const filtered = () => Boolean(props.state.query()) || props.state.filter() !== "all";
  const showEmpty = () => filtered() && props.state.order().length === 0;

  return (
    <>
      <div class="launcher__grid">
        <Show when={showEmpty()}>
          <div class="wcard wcard--empty" data-size="2x1" style="--w:2;--h:1">
            <div class="wcard__body">
              <EmptyBody state={props.state} />
            </div>
          </div>
        </Show>
        <For each={cards()}>
          {(item) => (
            <Card
              item={item}
              state={props.state}
              actions={props.actions}
              onResize={() => board.resize(item)}
              onRemove={() => board.remove(item.id)}
            />
          )}
        </For>
      </div>
    </>
  );
}

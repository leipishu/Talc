import { For, Show, createMemo, createSignal } from "solid-js";
import { forgetWorkspace, workspaces } from "../../app/workspaces";
import type { LauncherActions } from "./actions";
import { Card } from "./card";
import { EmptyBody } from "./cards";
import {
  WIDGETS,
  defaultLayout,
  moveCard,
  readLayout,
  reconcile,
  widgetDef,
  withSize,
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
  const setSize = (id: string, w: number, h: number) => save(withSize(items(), id, w, h));
  const move = (from: string, to: string) => save(moveCard(items(), from, to));
  const available = createMemo(() =>
    WIDGETS.filter((widget) => !items().some((item) => item.id === widget.id)),
  );
  return {
    items,
    add,
    remove,
    setSize,
    move,
    available,
    reset: () => save(defaultLayout(workspaces())),
  };
}

/** 卡片仪表盘：4 列网格，编辑模式下可拖动排序。 */
export function Board(props: {
  state: LauncherState;
  actions: LauncherActions;
  board: ReturnType<typeof useBoardLayout>;
  editing: boolean;
}) {
  const board = props.board;
  const [dragging, setDragging] = createSignal<string | null>(null);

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

  const remove = (item: CardLayout) => {
    if (board.items().length <= 1) return;
    if (item.id.startsWith("ws:")) {
      const entry = workspaces().find((row) => wsCardId(row) === item.id);
      if (entry) forgetWorkspace(entry.mode, entry.root);
    }
    board.remove(item.id);
  };

  const drop = (target: string) => {
    const from = dragging();
    if (from && from !== target) board.move(from, target);
    setDragging(null);
  };

  return (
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
            editing={props.editing}
            dragging={dragging() === item.id}
            onSize={(w, h) => board.setSize(item.id, w, h)}
            onRemove={() => remove(item)}
            onDragStart={() => setDragging(item.id)}
            onDrop={() => drop(item.id)}
            onDragEnd={() => setDragging(null)}
          />
        )}
      </For>
    </div>
  );
}

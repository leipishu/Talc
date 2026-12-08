import { For, Show } from "solid-js";
import { t } from "../../i18n";
import { IconFolderPlus, IconPlus, IconRefresh } from "../../ui/icons";
import { samePath } from "../store/tabs";
import { RowView } from "./Row";
import type { Row } from "./rows";
import { ROW } from "./rows";
import { useTreeKeys } from "../../ui/tree/keys";
import { useVirtual } from "../../ui/tree/virtual";
import { IconButton } from "../../ui/kit/core/IconButton";

/** 键盘回车"打开"时用的事件：没有修饰键，等同于普通单击。 */
const plainClick = new MouseEvent("click");

function activate(
  row: Row | undefined,
  onToggle: (path: string) => void,
  onPick: (row: Row, event: MouseEvent) => void,
): void {
  if (!row) return;
  if (row.node.kind === "dir") onToggle(row.node.path);
  else onPick(row, plainClick);
}

export function TreeHead(props: {
  query: string;
  onQuery: (value: string) => void;
  onRefresh: () => void;
  onNewNote: () => void;
  onNewFolder: () => void;
}) {
  return (
    <div class="ntree__head">
      <input
        class="ntree__filter"
        placeholder={t("notes.tree.filter")}
        value={props.query}
        onInput={(event) => props.onQuery(event.currentTarget.value)}
      />
      <IconButton label={t("notes.tree.refresh")} onClick={props.onRefresh}>
        <IconRefresh size={14} />
      </IconButton>
      <IconButton label={t("notes.tree.newFolder")} onClick={props.onNewFolder}>
        <IconFolderPlus size={14} />
      </IconButton>
      <IconButton label={t("notes.tree.newNote")} onClick={props.onNewNote}>
        <IconPlus size={14} />
      </IconButton>
    </div>
  );
}

function RowList(props: {
  rows: Row[];
  start: number;
  end: number;
  closed: Set<string>;
  selected: Set<string>;
  activePath: string | null;
  renaming: string | null;
  cursor: () => number;
  onPick: (row: Row, event: MouseEvent) => void;
  onRename: (path: string, name: string | null) => void;
  onMove: (paths: string[], toDir: string) => void;
}) {
  return (
    <For each={props.rows.slice(props.start, props.end)}>
      {(row, index) => (
        <RowView
          row={row}
          top={(props.start + index()) * ROW}
          open={!props.closed.has(row.node.path)}
          active={samePath(row.node.path, props.activePath)}
          selected={props.selected.has(row.node.path)}
          focused={props.start + index() === props.cursor()}
          renaming={props.renaming === row.node.path}
          dragPaths={props.selected.has(row.node.path) ? [...props.selected] : [row.node.path]}
          onPick={(event) => props.onPick(row, event)}
          onRename={(name) => props.onRename(row.node.path, name)}
          onMove={props.onMove}
        />
      )}
    </For>
  );
}

/** 键盘动作的接线：行从 `props.rows` 取，回车按目录 / 文件分流。 */
function bodyKeys(
  props: {
    rows: Row[];
    closed: Set<string>;
    onToggle: (path: string) => void;
    onPick: (row: Row, event: MouseEvent) => void;
  },
  ensure: (index: number) => void,
) {
  return useTreeKeys({
    count: () => props.rows.length,
    pathAt: (index) => props.rows[index]?.node.path ?? "",
    kindAt: (index) => props.rows[index]?.node.kind ?? "file",
    pick: (index) => activate(props.rows[index], props.onToggle, props.onPick),
    toggle: props.onToggle,
    ensure,
    isOpen: (path) => !props.closed.has(path),
  });
}

export function TreeBody(props: {
  rows: Row[];
  closed: Set<string>;
  selected: Set<string>;
  activePath: string | null;
  renaming: string | null;
  empty: string;
  onToggle: (path: string) => void;
  onPick: (row: Row, event: MouseEvent) => void;
  onRename: (path: string, name: string | null) => void;
  onMove: (paths: string[], toDir: string) => void;
  onContext: (event: MouseEvent) => void;
}) {
  const virtual = useVirtual(
    () => props.rows.length,
    () => ROW,
  );
  const keys = bodyKeys(props, virtual.ensure);

  return (
    <Show
      when={props.rows.length > 0}
      fallback={<p class="nempty__hint ntree__empty">{props.empty}</p>}
    >
      <div
        class="ntree__scroll"
        ref={virtual.bind}
        tabIndex={0}
        role="tree"
        aria-label={t("notes.side.files")}
        onScroll={(event) => virtual.setScrollTop(event.currentTarget.scrollTop)}
        onKeyDown={keys.onKeyDown}
        onContextMenu={props.onContext}
      >
        <div class="ntree__spacer" style={{ height: `${props.rows.length * ROW}px` }}>
          <RowList
            rows={props.rows}
            start={virtual.start()}
            end={virtual.end()}
            closed={props.closed}
            selected={props.selected}
            activePath={props.activePath}
            renaming={props.renaming}
            cursor={keys.cursor}
            onPick={(row, event) => {
              keys.moveTo(props.rows.indexOf(row));
              props.onPick(row, event);
            }}
            onRename={props.onRename}
            onMove={props.onMove}
          />
        </div>
      </div>
    </Show>
  );
}

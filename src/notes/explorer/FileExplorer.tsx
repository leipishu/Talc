import { For, Show, createMemo, createSignal } from "solid-js";
import { t } from "../../i18n";
import { IconFolderPlus, IconPlus, IconRefresh } from "../../ui/icons";
import {
  createFolderIn,
  createUntitled,
  loadInto,
  moveNoteFile,
  refreshTree,
  renameNoteFile,
} from "../io";
import { activeTab, samePath } from "../store/tabs";
import { RowView } from "./Row";
import { TreeMenu } from "./TreeMenu";
import { menuItems } from "./actions";
import type { MenuActions, Target } from "./actions";
import type { Row } from "./rows";
import { ROW } from "./rows";
import { useTreeKeys } from "./treeKeys";
import { useTreeRows } from "./useTree";
import { useDismiss, useLiveRefresh } from "./useLive";
import { useVirtual } from "./virtual";

function TreeHead(props: {
  query: string;
  onQuery: (value: string) => void;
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
      <button
        class="icon-btn"
        title={t("notes.tree.refresh")}
        aria-label={t("notes.tree.refresh")}
        onClick={() => refreshTree()}
      >
        <IconRefresh size={14} />
      </button>
      <button
        class="icon-btn"
        title={t("notes.tree.newFolder")}
        aria-label={t("notes.tree.newFolder")}
        onClick={props.onNewFolder}
      >
        <IconFolderPlus size={14} />
      </button>
      <button
        class="icon-btn"
        title={t("notes.tree.newNote")}
        aria-label={t("notes.tree.newNote")}
        onClick={props.onNewNote}
      >
        <IconPlus size={14} />
      </button>
    </div>
  );
}

function pickRow(row: Row | undefined, toggle: (path: string) => void): void {
  if (!row) return;
  if (row.node.kind === "dir") toggle(row.node.path);
  else void loadInto(row.node.path);
}

function TreeBody(props: {
  rows: Row[];
  closed: Set<string>;
  activePath: string | null;
  renaming: string | null;
  empty: string;
  onToggle: (path: string) => void;
  onRename: (path: string, name: string | null) => void;
  onMove: (from: string, toDir: string) => void;
  onContext: (event: MouseEvent) => void;
}) {
  const virtual = useVirtual(() => props.rows.length);
  const pick = (index: number): void => pickRow(props.rows[index], props.onToggle);

  const keys = useTreeKeys(
    () => props.rows,
    pick,
    props.onToggle,
    virtual.ensure,
    (path) => !props.closed.has(path),
  );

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
          <For each={props.rows.slice(virtual.start(), virtual.end())}>
            {(row, index) => (
              <RowView
                row={row}
                top={(virtual.start() + index()) * ROW}
                open={!props.closed.has(row.node.path)}
                active={samePath(row.node.path, props.activePath)}
                focused={virtual.start() + index() === keys.cursor()}
                renaming={props.renaming === row.node.path}
                onPick={() => {
                  const at = virtual.start() + index();
                  keys.moveTo(at);
                  pick(at);
                }}
                onRename={(name) => props.onRename(row.node.path, name)}
                onMove={props.onMove}
              />
            )}
          </For>
        </div>
      </div>
    </Show>
  );
}

export function FileExplorer() {
  const tree = useTreeRows();
  const [renaming, setRenaming] = createSignal<string | null>(null);
  const [menu, setMenu] = createSignal<{ x: number; y: number; target: Target | null } | null>(
    null,
  );

  const activePath = createMemo(() => activeTab()?.path ?? null);
  const empty = (): string =>
    tree.query().trim() ? t("notes.tree.noMatch") : t("notes.tree.empty");

  const startRename = (path: string | null): void => {
    if (path) setRenaming(path);
  };

  const actions: MenuActions = { startRename: setRenaming, afterCreate: startRename };

  const finishRename = (path: string, name: string | null): void => {
    setRenaming(null);
    if (name !== null) void renameNoteFile(path, name);
  };

  const onContext = (event: MouseEvent): void => {
    event.preventDefault();
    const row = (event.target as HTMLElement | null)?.closest<HTMLElement>(".nrow");
    const path = row?.dataset.path;
    const target: Target | null = path
      ? { path, kind: row?.dataset.kind === "dir" ? "dir" : "file" }
      : null;
    setMenu({ x: event.clientX, y: event.clientY, target });
  };

  useLiveRefresh();
  useDismiss(() => setMenu(null));

  return (
    <div class="ntree">
      <TreeHead
        query={tree.query()}
        onQuery={tree.setQuery}
        onNewNote={() => void createUntitled()}
        onNewFolder={() => void createFolderIn().then(startRename)}
      />

      <TreeBody
        rows={tree.rows()}
        closed={tree.closed()}
        activePath={activePath()}
        renaming={renaming()}
        empty={empty()}
        onToggle={tree.toggle}
        onRename={finishRename}
        onMove={(from, toDir) => void moveNoteFile(from, toDir)}
        onContext={onContext}
      />

      <Show when={menu()}>
        {(state) => (
          <TreeMenu
            x={state().x}
            y={state().y}
            items={menuItems(state().target, actions)}
            onClose={() => setMenu(null)}
          />
        )}
      </Show>
    </div>
  );
}

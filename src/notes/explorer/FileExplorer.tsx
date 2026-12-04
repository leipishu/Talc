import {
  For,
  Show,
  createEffect,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  onMount,
} from "solid-js";
import type { VaultNode } from "../../ipc";
import { t } from "../../i18n";
import { IconChevron, IconPlus } from "../../ui/icons";
import { listNotes } from "../fs";
import { createUntitled, loadInto } from "../io";
import { fsRev, setNoteCount } from "../store/status";
import { activeTab } from "../store/tabs";
import { workspace } from "../store/workspace";

interface Row {
  node: VaultNode;
  depth: number;
}

/** 行高必须与 `--n-row` 一致（notes.css）；虚拟滚动的位移全靠它换算。 */
const ROW = 26;

/** 目录折叠：记被收起的路径，子孙全部跳过。 */
function flatten(nodes: VaultNode[], closed: Set<string>): Row[] {
  const out: Row[] = [];
  let skipDepth: number | null = null;

  for (const node of nodes) {
    if (skipDepth !== null && node.depth > skipDepth) continue;
    skipDepth = null;
    out.push({ node, depth: node.depth });
    if (node.kind === "dir" && closed.has(node.path)) skipDepth = node.depth;
  }
  return out;
}

function search(nodes: VaultNode[], query: string): Row[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  return nodes
    .filter((node) => node.kind === "file" && node.name.toLowerCase().includes(needle))
    .map((node) => ({ node, depth: 0 }));
}

function useTreeRows() {
  const [closed, setClosed] = createSignal<Set<string>>(new Set());
  const [query, setQuery] = createSignal("");

  const [nodes] = createResource(
    () => [workspace.vault, fsRev()] as const,
    async ([root]) => {
      if (!root) return [] as VaultNode[];
      try {
        return await listNotes(root);
      } catch {
        return [] as VaultNode[];
      }
    },
  );

  createEffect(() => setNoteCount((nodes() ?? []).filter((node) => node.kind === "file").length));

  const rows = createMemo(() => {
    const list = nodes() ?? [];
    return query().trim() ? search(list, query()) : flatten(list, closed());
  });

  const toggle = (path: string): void => {
    const next = new Set(closed());
    if (next.has(path)) next.delete(path);
    else next.add(path);
    setClosed(next);
  };

  return { closed, query, setQuery, rows, toggle };
}

/** 固定行高虚拟滚动：5000 条目录只渲染可视区那三十来行。 */
function useVirtual(count: () => number) {
  let el: HTMLDivElement | undefined;
  const [scrollTop, setScrollTop] = createSignal(0);
  const [height, setHeight] = createSignal(480);

  const bind = (node: HTMLDivElement): void => {
    el = node;
  };

  onMount(() => {
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setHeight(entry.contentRect.height);
    });
    observer.observe(el);
    onCleanup(() => observer.disconnect());
  });

  const start = createMemo(() => Math.max(0, Math.floor(scrollTop() / ROW) - 6));
  const end = createMemo(() => Math.min(count(), Math.ceil((scrollTop() + height()) / ROW) + 6));

  const ensure = (index: number): void => {
    if (!el) return;
    const top = index * ROW;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ROW > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW - el.clientHeight;
  };

  return { bind, scrollTop, setScrollTop, start, end, ensure };
}

function useTreeKeys(
  rows: () => Row[],
  pick: (index: number) => void,
  toggle: (path: string) => void,
  ensure: (index: number) => void,
  isOpen: (path: string) => boolean,
) {
  const [cursor, setCursor] = createSignal(0);

  const moveTo = (index: number): void => {
    const max = Math.max(0, rows().length - 1);
    const next = Math.min(max, Math.max(0, index));
    setCursor(next);
    ensure(next);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const row = rows()[cursor()];
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveTo(cursor() + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveTo(cursor() - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(cursor());
    } else if (event.key === "ArrowRight" && row?.node.kind === "dir") {
      event.preventDefault();
      if (!isOpen(row.node.path)) toggle(row.node.path);
    } else if (event.key === "ArrowLeft" && row?.node.kind === "dir") {
      event.preventDefault();
      if (isOpen(row.node.path)) toggle(row.node.path);
    }
  };

  return { cursor, moveTo, onKeyDown };
}

function RowView(props: {
  row: Row;
  top: number;
  open: boolean;
  active: boolean;
  focused: boolean;
  onPick: () => void;
}) {
  const node = () => props.row.node;
  return (
    <div
      class="nrow"
      classList={{
        "is-dir": node().kind === "dir",
        "is-active": props.active,
        "is-cursor": props.focused,
      }}
      style={{ top: `${props.top}px`, "padding-left": `${8 + props.row.depth * 14}px` }}
      role="treeitem"
      aria-level={props.row.depth + 1}
      aria-expanded={node().kind === "dir" ? props.open : undefined}
      onClick={props.onPick}
    >
      <Show when={node().kind === "dir"} fallback={<span class="nrow__chev nrow__chev--empty" />}>
        <span class="nrow__chev" classList={{ "is-open": props.open }}>
          <IconChevron size={10} />
        </span>
      </Show>
      <span class="nrow__name">{node().name}</span>
    </div>
  );
}

function TreeBody(props: {
  rows: Row[];
  closed: Set<string>;
  activePath: string | null;
  empty: string;
  onToggle: (path: string) => void;
}) {
  const virtual = useVirtual(() => props.rows.length);

  const pick = (index: number): void => {
    const row = props.rows[index];
    if (!row) return;
    if (row.node.kind === "dir") props.onToggle(row.node.path);
    else void loadInto(row.node.path);
  };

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
      >
        <div class="ntree__spacer" style={{ height: `${props.rows.length * ROW}px` }}>
          <For each={props.rows.slice(virtual.start(), virtual.end())}>
            {(row, index) => (
              <RowView
                row={row}
                top={(virtual.start() + index()) * ROW}
                open={!props.closed.has(row.node.path)}
                active={row.node.path === props.activePath}
                focused={virtual.start() + index() === keys.cursor()}
                onPick={() => {
                  const at = virtual.start() + index();
                  keys.moveTo(at);
                  pick(at);
                }}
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
  const activePath = createMemo(() => activeTab()?.path ?? null);
  const empty = (): string =>
    tree.query().trim() ? t("notes.tree.noMatch") : t("notes.tree.empty");

  return (
    <div class="ntree">
      <div class="ntree__head">
        <input
          class="ntree__filter"
          placeholder={t("notes.tree.filter")}
          value={tree.query()}
          onInput={(event) => tree.setQuery(event.currentTarget.value)}
        />
        <button
          class="icon-btn"
          title={t("notes.tree.newNote")}
          aria-label={t("notes.tree.newNote")}
          onClick={() => void createUntitled()}
        >
          <IconPlus size={14} />
        </button>
      </div>

      <TreeBody
        rows={tree.rows()}
        closed={tree.closed()}
        activePath={activePath()}
        empty={empty()}
        onToggle={tree.toggle}
      />
    </div>
  );
}

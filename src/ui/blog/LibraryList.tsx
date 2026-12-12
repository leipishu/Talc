import { For, Show, createMemo, createSignal } from "solid-js";
import { renaming, setRenaming } from "../../app/fileOps";
import { t } from "../../i18n";
import type { Article } from "../../ipc";
import { useTreeKeys } from "../../ui/tree/keys";
import { useVirtual } from "../../ui/tree/virtual";
import { RenameInput } from "../RenameInput";
import { clickSuppressed, startArticleDrag } from "../shell/tabDrag";
import { flattenLibrary, ROW } from "./libraryRows";
import type { LibraryGroup, LibraryRow } from "./libraryRows";
import type { useLibrary } from "./useLibrary";

function stemOf(path: string): string {
  return (
    path
      .split("/")
      .pop()
      ?.replace(/\.mdx?$/i, "") ?? ""
  );
}

/** 一行文章：双击改名，右键出菜单，拖到编辑区边缘开分屏。
 *  改名走和文件树同一套逻辑。 */
export function ArticleRow(props: {
  article: Article;
  changed: boolean;
  active: boolean;
  cursor: boolean;
  onOpen: () => void;
  /** 按目录视图里按层级缩进；按状态视图不传 */
  indent?: number;
}) {
  const editing = () => renaming() === props.article.path;

  return (
    <Show
      when={editing()}
      fallback={
        <button
          class="art-item"
          classList={{ "is-on": props.active, "is-cursor": props.cursor }}
          style={{ "padding-left": `${8 + (props.indent ?? 0) * 12}px` }}
          onClick={() => {
            // 拖完紧接着的那次 click 要吞掉，否则松手会顺手打开这一篇
            if (!clickSuppressed()) props.onOpen();
          }}
          onPointerDown={(event) =>
            startArticleDrag(
              event,
              props.article.path,
              props.article.title || stemOf(props.article.path),
            )
          }
          onDblClick={(event) => {
            event.preventDefault();
            setRenaming(props.article.path);
          }}
          title={props.article.path}
          data-menu="file"
          data-path={props.article.path}
        >
          <span class="art-title">{props.article.title || t("article.untitled")}</span>
          <Show when={props.changed}>
            <span class="art-dot" title={t("article.changed")} />
          </Show>
          <span class="art-meta">{props.article.date.slice(0, 10)}</span>
        </button>
      }
    >
      <RenameInput
        path={props.article.path}
        initial={stemOf(props.article.path)}
        class="art-rename"
      />
    </Show>
  );
}

/** 分组头：点一下收起或展开。收起的组只剩这一行，虚拟滚动照旧按固定行高算。 */
function GroupRow(props: { row: Extract<LibraryRow, { kind: "group" }>; onToggle: () => void }) {
  return (
    <button class="art-group" aria-expanded={props.row.open} onClick={() => props.onToggle()}>
      <span>{props.row.open ? "▾" : "▸"}</span>
      {props.row.label} {props.row.count}
    </button>
  );
}

/** 一行：分组头或文章。分开成组件是为了让列表本身只回答"渲染哪一段"。 */
function RowItem(props: {
  row: LibraryRow;
  index: number;
  cursor: () => number;
  current: string | null;
  changed: Set<string>;
  onOpen: (article: Article) => void;
  onToggle: (id: string) => void;
}) {
  const row = props.row;
  if (row.kind === "group") {
    return <GroupRow row={row} onToggle={() => props.onToggle(row.id)} />;
  }
  const article = row.article;
  return (
    <ArticleRow
      article={article}
      changed={props.changed.has(article.path)}
      active={!!props.current?.endsWith(article.path)}
      cursor={props.index === props.cursor()}
      onOpen={() => props.onOpen(article)}
    />
  );
}

/** 四个分组：草稿 / 已发布 / 页面 / 仓库文档。空组由 `flattenLibrary` 收掉。 */
function groupsOf(lib: ReturnType<typeof useLibrary>): LibraryGroup[] {
  return [
    { id: "drafts", label: t("article.drafts"), items: lib.drafts() },
    { id: "published", label: t("article.published"), items: lib.published() },
    { id: "pages", label: t("article.pages"), items: lib.pages() },
    { id: "meta", label: t("article.repoFiles"), items: lib.meta() },
  ];
}

/** 收起的分组：仓库文档那组默认收起（它们不是文章，展开才看）。 */
function useCollapsed(initial: string[]) {
  const [closed, setClosed] = createSignal<Set<string>>(new Set(initial));
  const toggle = (id: string): void => {
    const next = new Set(closed());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setClosed(next);
  };
  return { closed, toggle };
}

/** 键盘动作的接线：分组头当目录（←→ 收起展开），文章当文件（Enter 打开）。 */
function listKeys(args: {
  rows: () => LibraryRow[];
  closed: () => Set<string>;
  toggle: (id: string) => void;
  open: (article: Article) => void;
  ensure: (index: number) => void;
}) {
  return useTreeKeys({
    count: () => args.rows().length,
    pathAt: (index) => {
      const row = args.rows()[index];
      if (!row) return "";
      return row.kind === "group" ? row.id : row.article.path;
    },
    kindAt: (index) => (args.rows()[index]?.kind === "group" ? "dir" : "file"),
    pick: (index) => {
      const row = args.rows()[index];
      if (!row) return;
      if (row.kind === "group") args.toggle(row.id);
      else args.open(row.article);
    },
    toggle: args.toggle,
    ensure: args.ensure,
    isOpen: (id) => !args.closed().has(id),
  });
}

/** 文章列表：分组拍平成一列，只渲染可视区那几十行。
 *
 *  博客的仓库动辄几千篇，全量铺开时首屏与滚动都在为看不见的节点付钱。
 *  行高固定 28px（与 `.art-item` / `.art-group` 对齐），位移全靠它换算。 */
export function LibraryList(props: {
  lib: ReturnType<typeof useLibrary>;
  current: string | null;
  onOpen: (article: Article) => void;
}) {
  const { closed, toggle } = useCollapsed(["meta"]);
  const groups = createMemo(() => groupsOf(props.lib));
  const rows = createMemo(() => flattenLibrary(groups(), closed()));
  const virtual = useVirtual(
    () => rows().length,
    () => ROW,
  );
  const keys = listKeys({ rows, closed, toggle, open: props.onOpen, ensure: virtual.ensure });

  return (
    <Show when={rows().length > 0} fallback={<p class="empty-state">{t("article.empty")}</p>}>
      <div
        class="art-list"
        ref={virtual.bind}
        tabIndex={0}
        role="tree"
        aria-label={t("tool.articles")}
        onScroll={(event) => virtual.setScrollTop(event.currentTarget.scrollTop)}
        onKeyDown={keys.onKeyDown}
      >
        {/* 顶部留出已滚过的行高，只把可视区这一段挂上去 */}
        <div style={{ "padding-top": `${virtual.start() * ROW}px` }}>
          <For each={rows().slice(virtual.start(), virtual.end())}>
            {(row, index) => (
              <RowItem
                row={row}
                index={virtual.start() + index()}
                cursor={keys.cursor}
                current={props.current}
                changed={props.lib.changed()}
                onOpen={props.onOpen}
                onToggle={toggle}
              />
            )}
          </For>
        </div>
      </div>
    </Show>
  );
}

import { For, Show, createMemo, createSignal } from "solid-js";
import { t } from "../../i18n";
import type { Article } from "../../ipc";
import { useTreeKeys } from "../../ui/tree/keys";
import { useVirtual } from "../../ui/tree/virtual";
import { ArticleRow } from "./ArticleRow";
import { flattenLibrary, ROW } from "./libraryRows";
import type { LibraryGroup, LibraryRow } from "./libraryRows";
import type { useLibrary } from "./useLibrary";
import { useLocaleGroups } from "./useLocaleGroups";

/** 分组头：点一下收起或展开。收起的组只剩这一行，虚拟滚动照旧按固定行高算。 */
function GroupRow(props: { row: Extract<LibraryRow, { kind: "group" }>; onToggle: () => void }) {
  return (
    <button class="art-group" aria-expanded={props.row.open} onClick={() => props.onToggle()}>
      <span>{props.row.open ? "▾" : "▸"}</span>
      {props.row.label} {props.row.count}
    </button>
  );
}

/** 语言组的展开/收起箭头。点它只切换展开，不打开文章。 */
function LocaleToggle(props: { open: boolean; onToggle: () => void }) {
  return (
    <span
      class="art-meta"
      data-locale-toggle
      title={t("article.localeToggle")}
      onClick={(event) => {
        event.stopPropagation();
        props.onToggle();
      }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {props.open ? "▾" : "▸"}
    </span>
  );
}

/** 语言组头：代表一篇逻辑页面，点击打开它的全部语言版本；箭头只负责展开/收起。 */
function LocaleGroupRow(props: {
  row: Extract<LibraryRow, { kind: "locale" }>;
  active: boolean;
  cursor: boolean;
  onOpenAll: () => void;
  onToggle: () => void;
}) {
  return (
    <button
      class="art-item"
      classList={{ "is-on": props.active, "is-cursor": props.cursor }}
      title={t("article.openLocales", { count: props.row.articles.length })}
      onClick={() => props.onOpenAll()}
    >
      <LocaleToggle open={props.row.open} onToggle={props.onToggle} />
      <span class="art-title">{props.row.title || t("article.untitled")}</span>
    </button>
  );
}

/** 一行：分组头、语言组头或文章。分开成组件是为了让列表本身只回答"渲染哪一段"。 */
function RowItem(props: {
  row: LibraryRow;
  index: number;
  cursor: () => number;
  current: string | null;
  changed: Set<string>;
  onOpen: (article: Article) => void;
  onOpenAll: (articles: Article[]) => void;
  onToggle: (id: string) => void;
  onToggleLocale: (key: string, total: number) => void;
}) {
  const row = props.row;
  if (row.kind === "group") {
    return <GroupRow row={row} onToggle={() => props.onToggle(row.id)} />;
  }
  if (row.kind === "locale") {
    // 展开时由子行承担高亮；收起时高亮落在组头上，避免出现两个选中项
    const active = !row.open && row.articles.some((item) => item.path === props.current);
    return (
      <LocaleGroupRow
        row={row}
        active={active}
        cursor={props.index === props.cursor()}
        onOpenAll={() => props.onOpenAll(row.articles)}
        onToggle={() => props.onToggleLocale(row.key, row.articles.length)}
      />
    );
  }
  const article = row.article;
  return (
    <ArticleRow
      article={article}
      changed={props.changed.has(article.path)}
      active={props.current === article.path}
      cursor={props.index === props.cursor()}
      indent={row.depth}
      label={row.depth > 0 ? article.path : undefined}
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

/** 键盘动作的接线：分组头当目录（←→ 收起展开），文章当文件（Enter 打开）。
 *  语言组头 Enter 打开全部语言版本，←→ 展开/收起。 */
function listKeys(args: {
  rows: () => LibraryRow[];
  closed: () => Set<string>;
  toggle: (id: string) => void;
  toggleLocale: (key: string, total: number) => void;
  open: (article: Article) => void;
  openAll: (articles: Article[]) => void;
  ensure: (index: number) => void;
}) {
  const keys = useTreeKeys({
    count: () => args.rows().length,
    pathAt: (index) => {
      const row = args.rows()[index];
      if (!row) return "";
      if (row.kind === "group") return row.id;
      if (row.kind === "locale") return row.key;
      return row.article.path;
    },
    kindAt: (index) => (args.rows()[index]?.kind === "group" ? "dir" : "file"),
    pick: (index) => {
      const row = args.rows()[index];
      if (!row) return;
      if (row.kind === "group") args.toggle(row.id);
      else if (row.kind === "locale") args.openAll(row.articles);
      else args.open(row.article);
    },
    toggle: args.toggle,
    ensure: args.ensure,
    isOpen: (id) => !args.closed().has(id),
  });
  const onKeyDown = (event: KeyboardEvent) => {
    const row = args.rows()[keys.cursor()];
    if (row?.kind === "locale" && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
      const next = event.key === "ArrowRight";
      if (next !== row.open) {
        event.preventDefault();
        args.toggleLocale(row.key, row.articles.length);
      }
      return;
    }
    keys.onKeyDown(event);
  };
  return { ...keys, onKeyDown };
}

/** 虚拟列表本体：顶部留出已滚过的行高，底部补足未渲染的行高。
 *  两边都补上，滚动高度才始终等于总行数——只补顶部会让滚动条越滚越短。 */
function ListBody(props: {
  rows: LibraryRow[];
  virtual: ReturnType<typeof useVirtual>;
  cursor: () => number;
  current: string | null;
  changed: Set<string>;
  onOpen: (article: Article) => void;
  onOpenAll: (articles: Article[]) => void;
  onToggle: (id: string) => void;
  onToggleLocale: (key: string, total: number) => void;
  onKeyDown: (event: KeyboardEvent) => void;
}) {
  const start = () => props.virtual.start();
  const end = () => props.virtual.end();
  return (
    <div
      class="art-list"
      ref={props.virtual.bind}
      tabIndex={0}
      role="tree"
      aria-label={t("tool.articles")}
      onScroll={(event) => props.virtual.setScrollTop(event.currentTarget.scrollTop)}
      onKeyDown={(event) => props.onKeyDown(event)}
    >
      <div
        style={{
          "padding-top": `${start() * ROW}px`,
          "padding-bottom": `${Math.max(0, props.rows.length - end()) * ROW}px`,
        }}
      >
        <For each={props.rows.slice(start(), end())}>
          {(row, index) => (
            <RowItem
              row={row}
              index={start() + index()}
              cursor={props.cursor}
              current={props.current}
              changed={props.changed}
              onOpen={props.onOpen}
              onOpenAll={props.onOpenAll}
              onToggle={props.onToggle}
              onToggleLocale={props.onToggleLocale}
            />
          )}
        </For>
      </div>
    </div>
  );
}

/** 文章列表：分组拍平成一列，只渲染可视区那几十行。
 *
 *  博客的仓库动辄几千篇，全量铺开时首屏与滚动都在为看不见的节点付钱。
 *  行高固定 28px（与 `.art-item` / `.art-group` 对齐），位移全靠它换算。 */
export function LibraryList(props: {
  lib: ReturnType<typeof useLibrary>;
  current: string | null;
  onOpen: (article: Article) => void;
  onOpenAll: (articles: Article[]) => void;
}) {
  const { closed, toggle } = useCollapsed(["meta"]);
  const locale = useLocaleGroups(() => props.current);
  const groups = createMemo(() => groupsOf(props.lib));
  const rows = createMemo(() => flattenLibrary(groups(), closed(), locale.isOpen));
  const virtual = useVirtual(
    () => rows().length,
    () => ROW,
  );
  const keys = listKeys({
    rows,
    closed,
    toggle,
    toggleLocale: locale.toggle,
    open: props.onOpen,
    openAll: props.onOpenAll,
    ensure: virtual.ensure,
  });

  return (
    <Show when={rows().length > 0} fallback={<p class="empty-state">{t("article.empty")}</p>}>
      <ListBody
        rows={rows()}
        virtual={virtual}
        cursor={keys.cursor}
        current={props.current}
        changed={props.lib.changed()}
        onOpen={props.onOpen}
        onOpenAll={props.onOpenAll}
        onToggle={toggle}
        onToggleLocale={locale.toggle}
        onKeyDown={keys.onKeyDown}
      />
    </Show>
  );
}

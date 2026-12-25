import { For, Show, createMemo, createSignal } from "solid-js";
import { blogConfig, updateBlogConfig } from "../../app/blogConfig";
import { t } from "../../i18n";
import type { Article } from "../../ipc";
import { useTreeKeys } from "../../ui/tree/keys";
import { useVirtual } from "../../ui/tree/virtual";
import { ArticleRow } from "./ArticleRow";
import { DIR_ROW, flattenBySection, groupBySection } from "./sectionRows";
import type { DirRow } from "./sectionRows";
import type { useLibrary } from "./useLibrary";

type DirEntry = Extract<DirRow, { kind: "dir" }>;

/** 目录行：点一下收起/展开，点右侧角标打开描述符文件（`_index.md`、`_category_.yml`）。 */
function DirRowView(props: { row: DirEntry; onToggle: () => void; onSource: () => void }) {
  return (
    <div
      class="art-group"
      role="button"
      tabIndex={-1}
      aria-expanded={props.row.open}
      style={{ "padding-left": `${8 + props.row.depth * 12}px` }}
      title={props.row.source ?? props.row.dir}
      onClick={() => props.onToggle()}
    >
      <span>{props.row.open ? "▾" : "▸"}</span>
      <span class="art-title">{props.row.title || t("article.rootDir")}</span>
      <span class="art-meta">{props.row.count}</span>
      <Show when={props.row.source}>
        {(source) => (
          <span
            class="art-meta"
            role="button"
            tabIndex={-1}
            title={source()}
            onClick={(event) => {
              event.stopPropagation();
              props.onSource();
            }}
          >
            {t("article.sectionConfig")}
          </span>
        )}
      </Show>
    </div>
  );
}

function RowItem(props: {
  row: DirRow;
  index: number;
  cursor: () => number;
  current: string | null;
  changed: Set<string>;
  onOpen: (article: Article) => void;
  onToggle: (dir: string) => void;
  onSource: (source: string) => void;
}) {
  const row = props.row;
  if (row.kind === "dir") {
    return (
      <DirRowView
        row={row}
        onToggle={() => props.onToggle(row.dir)}
        onSource={() => row.source && props.onSource(row.source)}
      />
    );
  }
  return (
    <ArticleRow
      article={row.article}
      changed={props.changed.has(row.article.path)}
      active={props.current === row.article.path}
      cursor={props.index === props.cursor()}
      indent={row.depth}
      onOpen={() => props.onOpen(row.article)}
    />
  );
}

/** 收起状态按仓库记住：下次打开同一个站点，看到的是自己上次留下的样子。 */
function useClosed() {
  const [closed, setClosed] = createSignal<Set<string>>(new Set(blogConfig().closedSections));
  const toggle = (dir: string) => {
    const next = new Set(closed());
    if (next.has(dir)) next.delete(dir);
    else next.add(dir);
    setClosed(next);
    updateBlogConfig({ closedSections: [...next] });
  };
  return { closed, toggle };
}

/** 行表：分节树拍平成一列，收起的分支只留目录行。 */
function rowsOf(lib: ReturnType<typeof useLibrary>, closed: Set<string>): DirRow[] {
  return flattenBySection(groupBySection(lib.articles() ?? [], lib.sections() ?? []), closed);
}

/** 键盘动作：目录行当目录（←→ 收起展开），文章当文件（Enter 打开）。 */
function dirKeys(args: {
  rows: () => DirRow[];
  toggle: (dir: string) => void;
  open: (article: Article) => void;
  ensure: (index: number) => void;
  closed: () => Set<string>;
}) {
  return useTreeKeys({
    count: () => args.rows().length,
    pathAt: (index) => {
      const row = args.rows()[index];
      if (!row) return "";
      return row.kind === "dir" ? row.dir : row.article.path;
    },
    kindAt: (index) => (args.rows()[index]?.kind === "dir" ? "dir" : "file"),
    pick: (index) => {
      const row = args.rows()[index];
      if (!row) return;
      if (row.kind === "dir") args.toggle(row.dir);
      else args.open(row.article);
    },
    toggle: args.toggle,
    ensure: args.ensure,
    isOpen: (dir) => !args.closed().has(dir),
  });
}

/** 按目录视图：目录行来自描述符，文章挂在最深的那层下面。
 *
 *  与「按状态」共用同一套行高与虚拟滚动，所以两种视图切换时滚动位置不打架。 */
export function SectionList(props: {
  lib: ReturnType<typeof useLibrary>;
  current: string | null;
  onOpen: (article: Article) => void;
  onSource: (relative: string) => void;
}) {
  const { closed, toggle } = useClosed();

  const rows = createMemo(() => rowsOf(props.lib, closed()));
  const virtual = useVirtual(
    () => rows().length,
    () => DIR_ROW,
  );
  const keys = dirKeys({
    rows,
    toggle,
    open: props.onOpen,
    ensure: virtual.ensure,
    closed,
  });

  return (
    <Show when={rows().length > 0} fallback={<p class="empty-state">{t("article.noSections")}</p>}>
      <div
        class="art-list"
        ref={virtual.bind}
        tabIndex={0}
        role="tree"
        aria-label={t("article.byDir")}
        onScroll={(event) => virtual.setScrollTop(event.currentTarget.scrollTop)}
        onKeyDown={keys.onKeyDown}
      >
        {/* 底部补足未渲染的行高，滚动高度保持等于总行数 */}
        <div
          style={{
            "padding-top": `${virtual.start() * DIR_ROW}px`,
            "padding-bottom": `${Math.max(0, rows().length - virtual.end()) * DIR_ROW}px`,
          }}
        >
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
                onSource={props.onSource}
              />
            )}
          </For>
        </div>
      </div>
    </Show>
  );
}

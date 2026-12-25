import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  onMount,
} from "solid-js";
import { gitGen } from "../../app/gitState";
import { t } from "../../i18n";
import type { GraphRow } from "../../ipc";
import { Button } from "../kit/core/Button";
import { Input } from "../kit/core/Input";
import { Select } from "../Select";
import { IconFocus } from "../icons";
import { CommitHoverCard } from "./CommitHoverCard";
import { CommitPane } from "./CommitPane";
import {
  changeScope,
  createGraphCtx,
  filterRows,
  loadFirst,
  loadMore,
  scopeOptions,
  selectRow,
  type GraphCtx,
} from "./graphController";
import { ROW_H } from "./graphGeometry";
import { GraphRowView } from "./GraphRowView";
import type { Git } from "./useGit";

export type GraphVariant = "panel" | "page";

function GraphHeader(props: { ctx: GraphCtx; variant: GraphVariant; onOpenTab?: () => void }) {
  const ctx = props.ctx;
  const changes = () => ctx.git.changes().length;
  return (
    <header class="ggraph__head" classList={{ "is-panel": props.variant === "panel" }}>
      <Show when={props.variant === "page"}>
        <span class="ggraph__title">{t("git.graph")}</span>
      </Show>
      <Select
        class="ggraph__scope"
        label={t("git.graphScope")}
        value={ctx.scope()}
        options={scopeOptions(ctx.git).map((option) => ({ id: option.value, label: option.label }))}
        onChange={(value) => changeScope(ctx, value)}
      />
      <Input
        class="ggraph__search"
        size="sm"
        placeholder={t("git.graphSearch")}
        value={ctx.search()}
        onInput={ctx.setSearch}
      />
      <Show when={changes() > 0 && props.variant === "page"}>
        <button
          type="button"
          class="git-linkbtn ggraph__changes"
          onClick={() => ctx.git.openWorkingDiff()}
        >
          {t("git.uncommitted")} · {changes()}
        </button>
      </Show>
      <Show when={props.onOpenTab}>
        <button
          type="button"
          class="git-mini"
          title={t("git.openInTab")}
          onClick={() => props.onOpenTab?.()}
        >
          <IconFocus size={12} />
        </button>
      </Show>
      <Button
        size="sm"
        appearance="ghost"
        disabled={ctx.loading()}
        onClick={() => void loadFirst(ctx)}
      >
        {t("git.refresh")}
      </Button>
    </header>
  );
}

/** 悬停浮窗的状态与延时：首次稍等，已有浮窗时快速切换；移出留一点余量好让指针进入浮窗。 */
function useHoverCard() {
  const [hovered, setHovered] = createSignal<{ row: GraphRow; rect: DOMRect } | null>(null);
  let showTimer: number | undefined;
  let hideTimer: number | undefined;
  const cancelShow = () => {
    if (showTimer !== undefined) window.clearTimeout(showTimer);
    showTimer = undefined;
  };
  const cancelHide = () => {
    if (hideTimer !== undefined) window.clearTimeout(hideTimer);
    hideTimer = undefined;
  };
  const enter = (row: GraphRow, rect: DOMRect) => {
    cancelShow();
    cancelHide();
    showTimer = window.setTimeout(() => setHovered({ row, rect }), hovered() ? 60 : 260);
  };
  const leave = () => {
    cancelShow();
    cancelHide();
    hideTimer = window.setTimeout(() => setHovered(null), 140);
  };
  const clear = () => {
    cancelShow();
    cancelHide();
    setHovered(null);
  };
  onCleanup(() => {
    cancelShow();
    cancelHide();
  });
  return { hovered, enter, leave, stay: cancelHide, clear };
}

/** 提交图列表的虚拟窗口：可见行与滚动事件。 */
function useGraphWindow(ctx: GraphCtx) {
  let listEl: HTMLDivElement | undefined;
  const [height, setHeight] = createSignal(480);
  onMount(() => {
    if (!listEl) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setHeight(rect.height);
    });
    observer.observe(listEl);
    onCleanup(() => observer.disconnect());
  });
  const visible = createMemo(() => filterRows(ctx.rows(), ctx.search()));
  const slice = createMemo(() => {
    const start = Math.max(0, Math.floor(ctx.scrollTop() / ROW_H) - 6);
    const count = Math.ceil(height() / ROW_H) + 12;
    return { start, items: visible().slice(start, start + count) };
  });
  const onScroll = (event: { currentTarget: HTMLDivElement }, clear: () => void) => {
    const el = event.currentTarget;
    ctx.setScrollTop(el.scrollTop);
    clear();
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) void loadMore(ctx);
  };
  return { bind: (el: HTMLDivElement) => (listEl = el), visible, slice, onScroll };
}

function GraphList(props: {
  ctx: GraphCtx;
  onSelect: (hash: string) => void;
  selectable: boolean;
}) {
  const ctx = props.ctx;
  const hover = useHoverCard();
  const view = useGraphWindow(ctx);
  const visible = () => view.visible();

  return (
    <>
      <div
        class="ggraph__list"
        ref={view.bind}
        onScroll={(event) => view.onScroll(event, hover.clear)}
      >
        <Show
          when={visible().length > 0}
          fallback={
            <p class="empty-state">{ctx.loading() ? t("git.loading") : t("git.graphEmpty")}</p>
          }
        >
          <div class="ggraph__spacer" style={{ height: `${visible().length * ROW_H}px` }}>
            <For each={view.slice().items}>
              {(row, index) => (
                <GraphRowView
                  row={row}
                  top={(view.slice().start + index()) * ROW_H}
                  selected={props.selectable && ctx.selected() === row.commit.hash}
                  compact={!props.selectable}
                  onSelect={props.onSelect}
                  onHover={hover.enter}
                  onHoverEnd={hover.leave}
                />
              )}
            </For>
          </div>
        </Show>
        <Show when={ctx.truncated()}>
          <p class="ggraph__hint">{t("git.graphTruncated")}</p>
        </Show>
      </div>
      <Show keyed when={hover.hovered()}>
        {(state) => (
          <CommitHoverCard
            row={state.row}
            rect={state.rect}
            git={ctx.git}
            onStay={hover.stay}
            onLeave={hover.leave}
          />
        )}
      </Show>
    </>
  );
}

/** 提交图主体：侧栏页签（紧凑列表，点击打开详情抽屉）与独立标签页（列表 + 详情）共用。 */
export function GraphWorkspace(props: { git: Git; variant: GraphVariant; onOpenTab?: () => void }) {
  const ctx = createGraphCtx(props.git);
  createEffect(
    on(
      () => [ctx.scope(), gitGen(), props.git.root()] as const,
      () => void loadFirst(ctx),
    ),
  );

  const select = (hash: string) => {
    if (props.variant === "page") selectRow(ctx, hash);
    else ctx.git.openCommitHash(hash);
  };

  return (
    <div
      class="ggraph"
      classList={{ "is-panel": props.variant === "panel", "is-page": props.variant === "page" }}
    >
      <GraphHeader ctx={ctx} variant={props.variant} onOpenTab={props.onOpenTab} />
      <div class="ggraph__body">
        <GraphList ctx={ctx} onSelect={select} selectable={props.variant === "page"} />
        <Show when={props.variant === "page"}>
          <CommitPane ctx={ctx} />
        </Show>
      </div>
    </div>
  );
}

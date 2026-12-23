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
import { Button } from "../kit/core/Button";
import { Input } from "../kit/core/Input";
import { Dialog } from "../kit/overlay/Dialog";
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
import { maxLaneOf, ROW_H } from "./graphGeometry";
import { GraphRowView } from "./GraphRowView";
import type { Git } from "./useGit";

function GraphHeader(props: { ctx: GraphCtx; onClose: () => void }) {
  const ctx = props.ctx;
  const changes = () => ctx.git.changes().length;
  return (
    <header class="ggraph__head">
      <span class="ggraph__title">{t("git.graph")}</span>
      <select
        class="ggraph__scope"
        aria-label={t("git.graphScope")}
        value={ctx.scope()}
        onChange={(event) => changeScope(ctx, event.currentTarget.value)}
      >
        <For each={scopeOptions(ctx.git)}>
          {(option) => <option value={option.value}>{option.label}</option>}
        </For>
      </select>
      <Input
        class="ggraph__search"
        size="sm"
        placeholder={t("git.graphSearch")}
        value={ctx.search()}
        onInput={ctx.setSearch}
      />
      <Show when={changes() > 0}>
        <button
          type="button"
          class="git-linkbtn ggraph__changes"
          onClick={() => ctx.git.openWorkingDiff()}
        >
          {t("git.uncommitted")} · {changes()}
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
      <Button size="sm" appearance="ghost" onClick={props.onClose}>
        {t("git.close")}
      </Button>
    </header>
  );
}

function GraphList(props: { ctx: GraphCtx }) {
  const ctx = props.ctx;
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
  const maxLane = createMemo(() => maxLaneOf(visible()));
  const slice = createMemo(() => {
    const start = Math.max(0, Math.floor(ctx.scrollTop() / ROW_H) - 6);
    const count = Math.ceil(height() / ROW_H) + 12;
    return { start, items: visible().slice(start, start + count) };
  });

  const onScroll = (event: { currentTarget: HTMLDivElement }) => {
    const el = event.currentTarget;
    ctx.setScrollTop(el.scrollTop);
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) void loadMore(ctx);
  };

  return (
    <div class="ggraph__list" ref={listEl} onScroll={onScroll}>
      <Show
        when={visible().length > 0}
        fallback={
          <p class="empty-state">{ctx.loading() ? t("git.loading") : t("git.graphEmpty")}</p>
        }
      >
        <div class="ggraph__spacer" style={{ height: `${visible().length * ROW_H}px` }}>
          <For each={slice().items}>
            {(row, index) => (
              <GraphRowView
                row={row}
                maxLane={maxLane()}
                top={(slice().start + index()) * ROW_H}
                selected={ctx.selected() === row.commit.hash}
                onSelect={(hash) => selectRow(ctx, hash)}
              />
            )}
          </For>
        </div>
      </Show>
      <Show when={ctx.truncated()}>
        <p class="ggraph__hint">{t("git.graphTruncated")}</p>
      </Show>
    </div>
  );
}

/** 全宽提交图：左侧虚拟滚动列表（SVG 泳道 + 提交信息），右侧选中提交的详情与操作。 */
export function GraphView(props: { git: Git; open: boolean; onClose: () => void }) {
  const ctx = createGraphCtx(props.git);
  createEffect(
    on(
      () => [props.open, ctx.scope(), gitGen(), props.git.root()] as const,
      ([open]) => {
        if (open) void loadFirst(ctx);
      },
    ),
  );

  return (
    <Show when={props.open}>
      <Dialog label={t("git.graph")} size="wide" class="ggraph" onClose={props.onClose}>
        <GraphHeader ctx={ctx} onClose={props.onClose} />
        <div class="ggraph__body">
          <GraphList ctx={ctx} />
          <CommitPane ctx={ctx} />
        </div>
      </Dialog>
    </Show>
  );
}

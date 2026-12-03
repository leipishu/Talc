import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import type { DiffFile } from "../../ipc";
import { t } from "../../i18n";
import { ROW_H, buildSplit, buildUnified, type SplitRow, type UnifiedRow } from "./diffModel";
import { SplitHalf, UnifiedLine, statusLabel } from "./diffRows";
import type { DiffSheetState } from "./sheet";

type Mode = "split" | "unified";

/** 大 patch 关掉换行后走虚拟滚动：只挂视口里的几十行。 */
const VIRTUAL_FROM = 220;

/** 左栏文件列表。只有一个文件时不显示，省一列空间。 */
function DiffRail(props: { files: DiffFile[]; active: number; onPick: (index: number) => void }) {
  return (
    <Show when={props.files.length > 1}>
      <nav class="dvs__rail">
        <For each={props.files}>
          {(item, index) => (
            <button
              class="dvs__railrow"
              classList={{ "is-on": index() === props.active }}
              title={item.new_path || item.old_path}
              onClick={() => props.onPick(index())}
            >
              <span class="dvs__flag" data-status={statusLabel(item.status)}>
                {statusLabel(item.status)}
              </span>
              <span class="dvs__railname">{item.new_path || item.old_path}</span>
              <span class="dvs__railstats">
                <b>+{item.add}</b>
                <i>−{item.del}</i>
              </span>
            </button>
          )}
        </For>
      </nav>
    </Show>
  );
}

function DiffFileBar(props: {
  file: DiffFile;
  mode: Mode;
  onMode: (mode: Mode) => void;
  wrap: boolean;
  onWrap: () => void;
}) {
  const path = () => props.file.new_path || props.file.old_path;
  return (
    <div class="dvs__filebar">
      <span class="dvs__path" title={path()}>
        <Show when={props.file.old_path && props.file.old_path !== props.file.new_path}>
          <span class="dvs__old">{props.file.old_path} → </span>
        </Show>
        {path()}
      </span>
      <span class="dvs__count">
        <b>+{props.file.add}</b>
        <i>−{props.file.del}</i>
      </span>
      <div class="dvs__tools">
        <div class="seg dvs__seg">
          <button
            classList={{ "is-on": props.mode === "split" }}
            onClick={() => props.onMode("split")}
          >
            {t("git.split")}
          </button>
          <button
            classList={{ "is-on": props.mode === "unified" }}
            onClick={() => props.onMode("unified")}
          >
            {t("git.unified")}
          </button>
        </div>
        <button class="dvs__toggle" classList={{ "is-on": props.wrap }} onClick={props.onWrap}>
          {t("git.wrap")}
        </button>
      </div>
    </div>
  );
}

/** 一行的渲染：hunk 标题、并排两栏、或者整行统一视图。 */
function DiffRow(props: { row: SplitRow | UnifiedRow; mode: Mode }) {
  return (
    <Show
      when={props.row.t === "hunk"}
      fallback={
        <Show
          when={props.mode === "split"}
          fallback={<UnifiedLine row={props.row as UnifiedRow} />}
        >
          <div class="dvs__pair">
            <SplitHalf cell={(props.row as SplitRow).left} side="left" />
            <SplitHalf cell={(props.row as SplitRow).right} side="right" />
          </div>
        </Show>
      }
    >
      <div class="dvr dvr--hunk">{props.row.header}</div>
    </Show>
  );
}

interface Window {
  virtual: () => boolean;
  start: () => number;
  end: () => number;
  total: () => number;
  rows: () => (SplitRow | UnifiedRow)[];
}

/** 换行模式下每行高度不定，不能算窗口，直接全渲染。 */
function createWindow(
  rows: () => (SplitRow | UnifiedRow)[],
  scrollTop: () => number,
  height: () => number,
  wrap: () => boolean,
): Window {
  const virtual = () => !wrap() && rows().length > VIRTUAL_FROM;
  const start = createMemo(() =>
    virtual() ? Math.max(0, Math.floor(scrollTop() / ROW_H) - 6) : 0,
  );
  const end = createMemo(() => {
    if (!virtual()) return rows().length;
    return Math.min(rows().length, start() + Math.ceil(height() / ROW_H) + 12);
  });
  return { virtual, start, end, total: () => rows().length, rows };
}

function DiffRows(props: {
  view: Window;
  mode: Mode;
  wrap: boolean;
  onScroll: (top: number) => void;
  ref: (el: HTMLDivElement) => void;
}) {
  return (
    <div
      class="dvs__rows"
      classList={{ "is-wrapped": props.wrap, "is-split": props.mode === "split" }}
      ref={props.ref}
      onScroll={(event) => props.onScroll(event.currentTarget.scrollTop)}
    >
      <Show when={props.view.virtual()}>
        <div style={{ height: `${props.view.start() * ROW_H}px` }} />
      </Show>
      <For each={props.view.rows().slice(props.view.start(), props.view.end())}>
        {(row) => <DiffRow row={row} mode={props.mode} />}
      </For>
      <Show when={props.view.virtual()}>
        <div style={{ height: `${(props.view.total() - props.view.end()) * ROW_H}px` }} />
      </Show>
    </div>
  );
}

export function DiffBody(props: { state: DiffSheetState }) {
  const [mode, setMode] = createSignal<Mode>("split");
  const [wrap, setWrap] = createSignal(false);
  const [active, setActive] = createSignal(0);
  const [scrollTop, setScrollTop] = createSignal(0);
  const [height, setHeight] = createSignal(640);
  let body: HTMLDivElement | undefined;

  const files = () => props.state.diff.files;
  const file = () => files()[Math.min(active(), files().length - 1)];
  const rows = createMemo<(SplitRow | UnifiedRow)[]>(() => {
    const target = file();
    if (!target) return [];
    return mode() === "split" ? buildSplit(target) : buildUnified(target);
  });
  const view = createWindow(rows, scrollTop, height, wrap);

  const jump = (index: number) => {
    setActive(index);
    setScrollTop(0);
    if (body) body.scrollTop = 0;
  };

  onMount(() => {
    if (!body) return;
    const observer = new ResizeObserver(() => setHeight(body?.clientHeight ?? 640));
    observer.observe(body);
    setHeight(body.clientHeight);
    onCleanup(() => observer.disconnect());
  });

  return (
    <>
      <DiffRail files={files()} active={active()} onPick={jump} />
      <div class="dvs__pane">
        <Show when={file()} fallback={<p class="git-empty dvs__empty">{t("git.noDiff")}</p>}>
          {(target) => (
            <>
              <DiffFileBar
                file={target()}
                mode={mode()}
                onMode={setMode}
                wrap={wrap()}
                onWrap={() => setWrap((value) => !value)}
              />
              <Show
                when={!target().binary}
                fallback={<p class="git-empty dvs__empty">{t("git.binary")}</p>}
              >
                <DiffRows
                  view={view}
                  mode={mode()}
                  wrap={wrap()}
                  onScroll={setScrollTop}
                  ref={(el) => (body = el)}
                />
              </Show>
            </>
          )}
        </Show>
      </div>
    </>
  );
}

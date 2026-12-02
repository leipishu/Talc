import { Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { useMode } from "../../app/modes/context";
import { paneTab, setFocusPane, splitOpen } from "../../app/modes/store";
import type { Pane } from "../../app/modes/types";
import { t } from "../../i18n";
import { Preview } from "../../preview/Preview";
import { EditorSurface } from "../editor/EditorSurface";
import { IconChevron } from "../icons";
import { PaperEmpty } from "./PaperEmpty";
import { Splitter } from "./Splitter";
import { TabStrip } from "./TabStrip";
import { draggingTab, dropSide } from "./tabDrag";

interface PanePreviewProps {
  open: () => boolean;
  setOpen: (value: boolean) => void;
  stacked: () => boolean;
  size: () => number;
  max: () => number;
}

/** 一栏自己的源码预览：够宽放右边，窄了放下边，可以单独收起。 */
function PanePreview(props: PanePreviewProps) {
  const ctx = useMode();
  return (
    <Show
      when={props.open()}
      fallback={
        <button
          class="preview-restore"
          title={t("preview.expand")}
          aria-label={t("preview.expand")}
          onClick={() => props.setOpen(true)}
        >
          <IconChevron size={12} />
        </button>
      }
    >
      <Splitter
        axis={props.stacked() ? "y" : "x"}
        invert
        size={props.size}
        max={props.stacked() ? undefined : props.max()}
        onResize={(next) =>
          ctx.patch(props.stacked() ? { previewHeight: next } : { preview: next })
        }
        reset={props.stacked() ? 260 : 380}
      />
      <Preview size={props.size} stacked={props.stacked} onCollapse={() => props.setOpen(false)} />
    </Show>
  );
}

/** 一栏：自己的标签条 + 属性条 + 格式栏 + 编辑器，源码模式下还能带自己的预览。
 *  两栏完全对称，谁都可以单独关掉。 */
function PaneSurface(props: { pane: Pane; preview?: boolean }) {
  const ctx = useMode();
  const [width, setWidth] = createSignal(1200);
  let host: HTMLDivElement | undefined;

  onMount(() => {
    if (!host) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(host);
    onCleanup(() => observer.disconnect());
  });

  const split = () => props.pane === "split";
  // 空窗格只留提示：没有文档就没有属性条、格式栏和编辑器
  const hasDoc = () => paneTab(ctx.id, props.pane) !== "";
  const open = () => (split() ? ctx.session.splitPreviewOpen : ctx.session.previewOpen);
  const setOpen = (value: boolean) =>
    ctx.patch(split() ? { splitPreviewOpen: value } : { previewOpen: value });

  // 这一栏宽度不够就把预览放下面；再窄就默认收起
  const stacked = () => width() < 900 || width() - ctx.session.preview < 520;
  const tiny = () => width() < 620;
  const max = () => Math.max(280, width() - 520);
  const size = () => (stacked() ? ctx.session.previewHeight : ctx.session.preview);

  createEffect(() => {
    if (props.preview && tiny() && open()) setOpen(false);
  });

  const style = () => {
    if (!split()) return undefined;
    return ctx.session.splitSide === "bottom"
      ? { height: `${ctx.session.splitSize}px` }
      : { width: `${ctx.session.splitSize}px` };
  };

  return (
    <main
      class="paper"
      classList={{ "pane-split": split() }}
      style={style()}
      onPointerDown={() => setFocusPane(ctx.id, props.pane)}
    >
      <TabStrip pane={props.pane} />

      <div class="paper__body" classList={{ "is-stacked": stacked() }} ref={host}>
        <div class="paper__main">
          <Show when={hasDoc()}>
            <EditorSurface pane={props.pane} />
          </Show>
          <PaperEmpty pane={props.pane} />
        </div>

        <Show when={props.preview && hasDoc() && ctx.session.view === "source"}>
          <PanePreview open={open} setOpen={setOpen} stacked={stacked} size={size} max={max} />
        </Show>
      </div>
    </main>
  );
}

/** 编辑区：一栏或两栏。两栏是同级窗格，各有自己的标签条与预览。 */
export function Stage(props: { preview?: boolean }) {
  const ctx = useMode();
  const [width, setWidth] = createSignal(1200);
  let host: HTMLDivElement | undefined;

  onMount(() => {
    if (!host) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(host);
    onCleanup(() => observer.disconnect());
  });

  const split = () => splitOpen(ctx.id);
  const left = () => ctx.session.splitSide === "left";
  const bottom = () => ctx.session.splitSide === "bottom";
  const splitMax = () => Math.max(280, width() - 420);
  const zone = () => (draggingTab() ? dropSide() : null);

  return (
    <div
      class="stage"
      ref={host}
      classList={{ "is-split": split(), "is-bottom": split() && bottom() }}
      data-drop="editor"
    >
      <Show when={split() && left()}>
        <PaneSurface pane="split" preview={props.preview} />
        <Splitter
          axis="x"
          size={() => ctx.session.splitSize}
          max={splitMax()}
          onResize={(size) => ctx.patch({ splitSize: size })}
          reset={420}
        />
      </Show>

      <PaneSurface pane="main" preview={props.preview} />

      <Show when={split() && !left()}>
        <Splitter
          axis={bottom() ? "y" : "x"}
          invert
          size={() => ctx.session.splitSize}
          max={bottom() ? undefined : splitMax()}
          onResize={(size) => ctx.patch({ splitSize: size })}
          reset={bottom() ? 260 : 420}
        />
        <PaneSurface pane="split" preview={props.preview} />
      </Show>

      <Show when={zone()}>{(side) => <div class={`dropzone dropzone--${side()}`} />}</Show>
    </div>
  );
}

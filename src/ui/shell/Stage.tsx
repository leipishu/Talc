import { Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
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
import { dragWidth, draggingTab, dropPane, dropSide, ghost } from "./tabDrag";

/** 量元素宽度：窗格与编辑区都靠它决定"并排还是上下"。 */
function useWidth(ref: () => HTMLElement | undefined) {
  const [width, setWidth] = createSignal(1200);
  onMount(() => {
    const el = ref();
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    onCleanup(() => observer.disconnect());
  });
  return width;
}

/** 一栏的预览状态：开合、方向、尺寸、上限，两栏各算各的。 */
function usePanePreview(pane: Pane, width: () => number, enabled?: boolean) {
  const ctx = useMode();
  const split = pane === "split";

  const open = () => (split ? ctx.session.splitPreviewOpen : ctx.session.previewOpen);
  const setOpen = (value: boolean) =>
    ctx.patch(split ? { splitPreviewOpen: value } : { previewOpen: value });

  const base = () => (split ? ctx.session.splitPreview : ctx.session.preview);
  const stacked = () => width() < 900 || width() - base() < 520;
  const tiny = () => width() < 620;
  const max = () => Math.max(280, width() - 520);
  const size = () => {
    if (split) return stacked() ? ctx.session.splitPreviewHeight : ctx.session.splitPreview;
    return stacked() ? ctx.session.previewHeight : ctx.session.preview;
  };
  const resize = (next: number) => {
    if (split) ctx.patch(stacked() ? { splitPreviewHeight: next } : { splitPreview: next });
    else ctx.patch(stacked() ? { previewHeight: next } : { preview: next });
  };

  createEffect(() => {
    if (enabled && tiny() && open()) setOpen(false);
  });

  return { open, setOpen, stacked, max, size, resize };
}

interface PanePreviewProps {
  pane: Pane;
  open: () => boolean;
  setOpen: (value: boolean) => void;
  stacked: () => boolean;
  size: () => number;
  max: () => number;
  onResize: (size: number) => void;
}

/** 一栏自己的源码预览：够宽放右边，窄了放下边，可以单独收起。 */
function PanePreview(props: PanePreviewProps) {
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
        onResize={props.onResize}
        reset={props.stacked() ? 260 : 380}
      />
      <Preview
        pane={props.pane}
        size={props.size}
        stacked={props.stacked}
        onCollapse={() => props.setOpen(false)}
      />
    </Show>
  );
}

/** 一栏：自己的标签条 + 属性条 + 格式栏 + 编辑器，源码模式下还能带自己的预览。
 *  两栏完全对称，谁都可以单独关掉。 */
function PaneSurface(props: { pane: Pane; preview?: boolean; maxWidth?: () => number }) {
  const ctx = useMode();
  let host: HTMLDivElement | undefined;
  const width = useWidth(() => host);

  const split = () => props.pane === "split";
  // 空窗格只留提示：没有文档就没有属性条、格式栏和编辑器
  const hasDoc = () => paneTab(ctx.id, props.pane) !== "";
  const view = usePanePreview(props.pane, () => width(), props.preview);

  // 尺寸按可用空间夹紧：窗口变小以后旧尺寸不会把另一栏挤没
  const style = () => {
    if (!split()) return undefined;
    if (ctx.session.splitSide === "bottom") {
      const cap = Math.max(200, Math.round(window.innerHeight * 0.55));
      return { height: `${Math.min(ctx.session.splitSize, cap)}px` };
    }
    const cap = props.maxWidth?.() ?? Number.POSITIVE_INFINITY;
    return { width: `${Math.min(ctx.session.splitSize, cap)}px` };
  };

  return (
    <main
      class="paper"
      classList={{ "pane-split": split(), "is-drop-target": dropPane() === props.pane }}
      style={style()}
      data-pane={props.pane}
      onPointerDown={() => setFocusPane(ctx.id, props.pane)}
    >
      <TabStrip pane={props.pane} />

      <div class="paper__body" classList={{ "is-stacked": view.stacked() }} ref={host}>
        <div class="paper__main">
          <Show when={hasDoc()}>
            <EditorSurface pane={props.pane} />
          </Show>
          <PaperEmpty pane={props.pane} />
        </div>

        <Show when={props.preview && hasDoc() && ctx.session.view === "source"}>
          <PanePreview
            pane={props.pane}
            open={view.open}
            setOpen={view.setOpen}
            stacked={view.stacked}
            size={view.size}
            max={view.max}
            onResize={view.resize}
          />
        </Show>
      </div>
    </main>
  );
}

/** 拖动中的小标签：挂在 body 上，不会被窗格的 overflow 裁掉。 */
function DragGhost() {
  return (
    <Show when={ghost()}>
      {(g) => (
        <Portal>
          <div
            class="tab-ghost"
            style={{
              width: `${dragWidth()}px`,
              transform: `translate3d(${g().x + 12}px, ${g().y + 10}px, 0)`,
            }}
          >
            <span class="tab-ghost__name">{g().label}</span>
          </div>
        </Portal>
      )}
    </Show>
  );
}

/** 编辑区：一栏或两栏。两栏是同级窗格，各有自己的标签条与预览。 */
export function Stage(props: { preview?: boolean }) {
  const ctx = useMode();
  let host: HTMLDivElement | undefined;
  const width = useWidth(() => host);

  const split = () => splitOpen(ctx.id);
  const left = () => ctx.session.splitSide === "left";
  const bottom = () => ctx.session.splitSide === "bottom";
  const splitMax = () => Math.max(280, width() - 420);
  const zone = () => (draggingTab() ? dropSide() : null);
  const resize = (size: number) => ctx.patch({ splitSize: size });

  return (
    <div
      class="stage"
      ref={host}
      classList={{ "is-split": split(), "is-bottom": split() && bottom() }}
      data-drop="editor"
    >
      <Show when={split() && left()}>
        <PaneSurface pane="split" preview={props.preview} maxWidth={splitMax} />
        <Splitter
          axis="x"
          size={() => ctx.session.splitSize}
          max={splitMax()}
          onResize={resize}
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
          onResize={resize}
          reset={bottom() ? 260 : 420}
        />
        <PaneSurface pane="split" preview={props.preview} maxWidth={splitMax} />
      </Show>

      <Show when={zone()}>{(side) => <div class={`dropzone dropzone--${side()}`} />}</Show>
      <DragGhost />
    </div>
  );
}

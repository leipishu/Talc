import { Show, createEffect } from "solid-js";
import { reportFocused } from "../../app/cursor";
import type { FeatureMode } from "../../app/features";
import { useMode } from "../../app/modes/context";
import { useWidth } from "./useWidth";
import { paneTab, paneText, paneView, setFocusPane, splitOpen } from "../../app/modes/store";
import type { Pane } from "../../app/modes/types";
import { t } from "../../i18n";
import { Preview } from "../../preview/Preview";
import { EditorSurface } from "../editor/EditorSurface";
import { IconChevron } from "../icons";
import { DropRegion } from "./DropRegion";
import { PaperEmpty } from "./PaperEmpty";
import { Splitter } from "./Splitter";
import { TabStrip } from "./TabStrip";
import { draggingArticle, draggingTab, dropPane, dropSide } from "./tabDrag";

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
  text: () => string;
  mode: FeatureMode;
  open: () => boolean;
  setOpen: (value: boolean) => void;
  stacked: () => boolean;
  size: () => number;
  max: () => number;
  onResize: (size: number) => void;
}

/** 一栏自己的源码预览：够宽放右边，窄了放下边，可以单独收起。
 *  收起时预览栏不卸载，只滑出去——和侧栏开合是同一套动作。 */
function PanePreview(props: PanePreviewProps) {
  return (
    <>
      <Show when={!props.open()}>
        <button
          class="preview-restore"
          title={t("preview.expand")}
          aria-label={t("preview.expand")}
          onClick={() => props.setOpen(true)}
        >
          <IconChevron size={12} />
        </button>
      </Show>

      <Show when={props.open()}>
        <Splitter
          axis={props.stacked() ? "y" : "x"}
          invert
          size={props.size}
          max={props.stacked() ? undefined : props.max()}
          onResize={props.onResize}
          reset={props.stacked() ? 260 : 380}
        />
      </Show>

      <Preview
        text={props.text}
        mode={props.mode}
        open={props.open}
        size={props.size}
        stacked={props.stacked}
        onCollapse={() => props.setOpen(false)}
      />
    </>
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
    // 上下分屏量的是高度，左右量的是宽度
    if (ctx.session.splitSide === "bottom" || ctx.session.splitSide === "top") {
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
      onPointerDown={() => {
        setFocusPane(ctx.id, props.pane);
        // 状态栏的行列号跟着焦点走：换栏之后立刻读一次那一栏的光标
        reportFocused();
      }}
    >
      <TabStrip pane={props.pane} />

      <div class="paper__body" classList={{ "is-stacked": view.stacked() }} ref={host}>
        <div class="paper__main">
          <Show when={hasDoc()}>
            <EditorSurface pane={props.pane} />
          </Show>
          <PaperEmpty pane={props.pane} />
        </div>

        <Show when={props.preview && hasDoc() && paneView(ctx.id, props.pane) === "source"}>
          <PanePreview
            text={() => paneText(ctx.id, props.pane)}
            mode={ctx.id}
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

/** 两栏的骨架：左右 / 上下由会话里的 splitSide 决定。 */
function StageLayout(props: { preview?: boolean; width: () => number }) {
  const ctx = useMode();
  const split = () => splitOpen(ctx.id);
  const left = () => ctx.session.splitSide === "left";
  // 上下都是"沿 y 轴分"，区别只在副栏落在主栏下面还是上面（见 .stage.is-top）
  const vertical = () => ctx.session.splitSide === "bottom" || ctx.session.splitSide === "top";
  const splitMax = () => Math.max(280, props.width() - 420);
  const resize = (size: number) => ctx.patch({ splitSize: size });

  return (
    <>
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
          axis={vertical() ? "y" : "x"}
          invert
          size={() => ctx.session.splitSize}
          max={vertical() ? undefined : splitMax()}
          onResize={resize}
          reset={vertical() ? 260 : 420}
        />
        <PaneSurface pane="split" preview={props.preview} maxWidth={splitMax} />
      </Show>
    </>
  );
}

/** 编辑区：一栏或两栏。两栏是同级窗格，各有自己的标签条与预览。
 *  拖动标签到边缘时只盖一层落点轮廓，真正的排版一动不动。 */
export function Stage(props: { preview?: boolean }) {
  const ctx = useMode();
  let host: HTMLDivElement | undefined;
  const width = useWidth(() => host);

  const split = () => splitOpen(ctx.id);
  // 标签和侧栏文章都会开出分屏，落点提示是同一块：手上有没有东西由两个信号共同决定
  const side = () => (draggingTab() || draggingArticle() ? dropSide() : null);

  return (
    <div
      class="stage"
      ref={host}
      classList={{
        "is-split": split(),
        "is-bottom": split() && ctx.session.splitSide === "bottom",
        "is-top": split() && ctx.session.splitSide === "top",
      }}
      data-drop="editor"
    >
      <StageLayout preview={props.preview} width={width} />
      <Show when={side()}>{(at) => <DropRegion side={at()} />}</Show>
    </div>
  );
}

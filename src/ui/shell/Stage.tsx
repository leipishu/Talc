import { For, Show, createEffect, createMemo } from "solid-js";
import { reportFocused } from "../../app/cursor";
import type { FeatureMode } from "../../app/features";
import { useMode } from "../../app/modes/context";
import { useWidth } from "./useWidth";
import {
  leafIds,
  paneTab,
  paneText,
  paneView,
  patchPreview,
  previewOf,
  setFocusPane,
} from "../../app/modes/store";
import type { LeafId } from "../../app/modes/types";
import { resizeSplit } from "../../app/modes/layout";
import { boundsOf, splitLines } from "../../layout/layoutTree";
import type { Rect } from "../../layout/layoutTree";
import { PaneSplitter } from "../../layout/PaneSplitter";
import { t } from "../../i18n";
import { Preview } from "../../preview/Preview";
import { EditorSurface } from "../editor/EditorSurface";
import { IconChevron } from "../icons";
import { DropHint } from "./DropHint";
import { PaperEmpty } from "./PaperEmpty";
import { Splitter } from "./Splitter";
import { TabStrip } from "./TabStrip";
import { dragLabel, draggingArticle, draggingTab, dropPane, dropSplit } from "./tabDrag";

const percent = (value: number): string => `${(value * 100).toFixed(4)}%`;

function boxOf(rect: Rect | undefined): Record<string, string> {
  if (!rect) return { display: "none" };
  return {
    left: percent(rect.x),
    top: percent(rect.y),
    width: percent(rect.w),
    height: percent(rect.h),
  };
}

/** 一栏的预览状态：开合、方向、尺寸、上限，各叶各算各的。 */
function useLeafPreview(leafId: LeafId, width: () => number, enabled?: boolean) {
  const ctx = useMode();
  const state = () => previewOf(ctx.id, leafId);

  const open = () => state().open;
  const setOpen = (value: boolean) => patchPreview(ctx.id, leafId, { open: value });

  const stacked = () => width() < 900 || width() - state().size < 520;
  const tiny = () => width() < 620;
  const max = () => Math.max(280, width() - 520);
  const size = () => (stacked() ? state().height : state().size);
  const resize = (next: number) =>
    patchPreview(ctx.id, leafId, stacked() ? { height: next } : { size: next });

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

/** 一叶：自己的标签条 + 属性条 + 格式栏 + 编辑器，源码模式下还能带自己的预览。
 *  每一叶完全对称，谁都可以单独关掉。 */
function PaneSurface(props: { leafId: LeafId; preview?: boolean }) {
  const ctx = useMode();
  let host: HTMLDivElement | undefined;
  const width = useWidth(() => host);

  // 空窗格只留提示：没有文档就没有属性条、格式栏和编辑器
  const hasDoc = () => paneTab(ctx.id, props.leafId) !== "";
  const view = useLeafPreview(props.leafId, () => width(), props.preview);

  return (
    <main
      class="paper"
      classList={{ "is-drop-target": dropPane() === props.leafId }}
      data-leaf-id={props.leafId}
      onPointerDown={() => {
        setFocusPane(ctx.id, props.leafId);
        // 状态栏的行列号跟着焦点走：换栏之后立刻读一次那一栏的光标
        reportFocused();
      }}
    >
      <TabStrip leafId={props.leafId} />

      <div class="paper__body" classList={{ "is-stacked": view.stacked() }} ref={host}>
        <div class="paper__main">
          <Show when={hasDoc()}>
            <EditorSurface leafId={props.leafId} />
          </Show>
          <PaperEmpty leafId={props.leafId} />
        </div>

        <Show when={props.preview && hasDoc() && paneView(ctx.id, props.leafId) === "source"}>
          <PanePreview
            text={() => paneText(ctx.id, props.leafId)}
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

/** 拖标签到某一叶的边缘：盖在那一半上的落点示意，松手之后新窗格就长在这一块。 */
function useDropBox(): () => Record<string, string> | null {
  const ctx = useMode();
  return createMemo(() => {
    const at = dropSplit();
    if (!at) return null;
    const rect = boundsOf(ctx.session.layout).get(at.leafId);
    if (!rect) return null;

    const horizontal = at.side === "left" || at.side === "right";
    const w = horizontal ? rect.w / 2 : rect.w;
    const h = horizontal ? rect.h : rect.h / 2;
    const x = at.side === "right" ? rect.x + rect.w / 2 : rect.x;
    const y = at.side === "bottom" ? rect.y + rect.h / 2 : rect.y;
    return boxOf({ x, y, w, h });
  });
}

/** 编辑区：叶子平铺 + 分隔条浮在接缝上。
 *
 *  刻意不做递归组件。分屏意味着"某个叶子换了父节点"，递归写法会逼 Solid 把整棵
 *  子树销毁重建——编辑器、滚动位置、撤销栈全跟着丢。这里按 id 列出叶子：
 *  分屏只是多一个格子，原来的叶子原地不动。 */
export function Stage(props: { preview?: boolean }) {
  const ctx = useMode();
  const ids = createMemo(() => leafIds(ctx.id));
  const rects = createMemo(() => boundsOf(ctx.session.layout));
  const lines = createMemo(() => splitLines(ctx.session.layout));
  const drop = useDropBox();

  // 标签和侧栏文章都会开出分屏，落点提示是同一块
  const dragSplit = () => (draggingTab() || draggingArticle() ? dropSplit() : null);

  return (
    <div class="stage" data-drop="editor" classList={{ "is-split": ids().length > 1 }}>
      <For each={ids()}>
        {(leafId) => (
          <div class="stage__cell" style={boxOf(rects().get(leafId))}>
            <PaneSurface leafId={leafId} preview={props.preview} />
          </div>
        )}
      </For>

      <For each={lines()}>
        {(line) => (
          <PaneSplitter
            splitId={line.id}
            dir={line.dir}
            rect={line.rect}
            ratio={line.ratio}
            class="stage__bar"
            onResize={(splitId, ratio) => resizeSplit(ctx.id, splitId, ratio)}
          />
        )}
      </For>

      <Show when={dragSplit() ? drop() : null}>
        {(style) => (
          <div class="stage__drop" style={style()} aria-hidden="true">
            <DropHint label={dragLabel()} />
          </div>
        )}
      </Show>
    </div>
  );
}

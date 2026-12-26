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
  tabById,
  tabName,
  tabVirtual,
} from "../../app/modes/store";
import type { LeafId } from "../../app/modes/types";
import { resizeSplit } from "../../app/modes/layout";
import { cachedView } from "../../app/modes/view";
import type { EditorView } from "@codemirror/view";
import { boundsOf, splitLines } from "../../layout/layoutTree";
import type { Rect, SplitLine } from "../../layout/layoutTree";
import { PaneSplitter } from "../../layout/PaneSplitter";
import { t } from "../../i18n";
import { Preview } from "../../preview/Preview";
import { EditorSurface } from "../editor/EditorSurface";
import { IconChevron } from "../icons";
import { DropZones } from "./DropZones";
import { PaperEmpty } from "./PaperEmpty";
import { Splitter } from "./Splitter";
import { TabStrip } from "./TabStrip";
import { overlayFor } from "./dropTarget";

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
function useLeafPreview(leafId: LeafId, width: () => number) {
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

  // 窄到放不下并排时自动收起：博客与简单模式共用同一条规则
  createEffect(() => {
    if (tiny() && open()) setOpen(false);
  });

  return { open, setOpen, stacked, max, size, resize };
}

interface PanePreviewProps {
  text: () => string;
  /** 这一栏当前文档的路径：预览里的相对图片按它解析 */
  path: () => string;
  /** 没有 front-matter 标题时的兜底：这一栏的文件名 */
  title: string;
  mode: FeatureMode;
  open: () => boolean;
  setOpen: (value: boolean) => void;
  stacked: () => boolean;
  size: () => number;
  max: () => number;
  onResize: (size: number) => void;
  /** 这一栏的编辑器视图：预览滚动同步用 */
  view: () => EditorView | null;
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
        path={props.path}
        title={props.title}
        mode={props.mode}
        open={props.open}
        size={props.size}
        stacked={props.stacked}
        onCollapse={() => props.setOpen(false)}
        view={props.view}
      />
    </>
  );
}

/** 一叶：自己的标签条 + 属性条 + 格式栏 + 编辑器，源码模式下还能带自己的预览。
 *  每一叶完全对称，谁都可以单独关掉。 */
function PaneSurface(props: { leafId: LeafId }) {
  const ctx = useMode();
  let host: HTMLDivElement | undefined;
  const width = useWidth(() => host);

  // 空窗格只留提示：没有文档就没有属性条、格式栏和编辑器
  const hasDoc = () => paneTab(ctx.id, props.leafId) !== "";
  const view = useLeafPreview(props.leafId, () => width());
  // 预览顶部没有 front-matter 标题时退回文件名，不写"无标题"
  const title = () => {
    const tab = tabById(ctx.id, paneTab(ctx.id, props.leafId));
    return tab ? tabName(tab).replace(/\.mdx?$/i, "") : "";
  };

  return (
    <main
      class="paper"
      data-leaf-id={props.leafId}
      onPointerDown={() => {
        setFocusPane(ctx.id, props.leafId);
        // 状态栏的行列号跟着焦点走：换栏之后立刻读一次那一栏的光标
        reportFocused();
      }}
    >
      <TabStrip leafId={props.leafId} />
      <Show when={overlayFor(props.leafId)}>{(target) => <DropZones target={target()} />}</Show>

      <div class="paper__body" classList={{ "is-stacked": view.stacked() }} ref={host}>
        <div class="paper__main">
          <Show when={hasDoc()}>
            <EditorSurface leafId={props.leafId} />
          </Show>
          <PaperEmpty leafId={props.leafId} />
        </div>

        {/* 虚拟标签（封面工作台 / 站点控制台 / 提交图 / 差异 / 开发预览）没有 markdown 正文，
            源码模式下也不该出现内置预览栏或它的展开按钮 */}
        <Show
          when={
            hasDoc() &&
            !tabVirtual(ctx.id, props.leafId) &&
            paneView(ctx.id, props.leafId) === "source"
          }
        >
          <PanePreview
            text={() => paneText(ctx.id, props.leafId)}
            path={() => tabById(ctx.id, paneTab(ctx.id, props.leafId))?.path ?? ""}
            title={title()}
            mode={ctx.id}
            open={view.open}
            setOpen={view.setOpen}
            stacked={view.stacked}
            size={view.size}
            max={view.max}
            onResize={view.resize}
            view={() => cachedView(ctx.id, props.leafId)}
          />
        </Show>
      </div>
    </main>
  );
}

/** 编辑区：叶子平铺 + 分隔条浮在接缝上。
 *
 *  刻意不做递归组件。分屏意味着"某个叶子换了父节点"，递归写法会逼 Solid 把整棵
 *  子树销毁重建——编辑器、滚动位置、撤销栈全跟着丢。这里按 id 列出叶子：
 *  分屏只是多一个格子，原来的叶子原地不动。 */
export function Stage() {
  const ctx = useMode();
  const ids = createMemo(() => leafIds(ctx.id));
  const rects = createMemo(() => boundsOf(ctx.session.layout));
  // 分隔条按 id 渲染、几何现取：`splitLines` 每次都产出新对象，按引用进 For
  // 会在每次改比例时销毁重建，拖拽跟着被 onCleanup 收掉（见 PaneSplitter）。
  const lines = createMemo(() => {
    const map = new Map<string, SplitLine>();
    for (const line of splitLines(ctx.session.layout)) map.set(line.id, line);
    return map;
  });
  const splitIds = createMemo(() => [...lines().keys()]);

  return (
    <div class="stage" data-drop="editor" classList={{ "is-split": ids().length > 1 }}>
      <For each={ids()}>
        {(leafId) => (
          <div class="stage__cell" style={boxOf(rects().get(leafId))}>
            <PaneSurface leafId={leafId} />
          </div>
        )}
      </For>

      <For each={splitIds()}>
        {(splitId) => (
          <PaneSplitter
            splitId={splitId}
            line={() => lines().get(splitId)}
            class="stage__bar"
            onResize={(id, ratio) => resizeSplit(ctx.id, id, ratio)}
          />
        )}
      </For>
    </div>
  );
}

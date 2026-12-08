import { For, Show, createMemo } from "solid-js";
import { boundsOf, collectLeaves, splitLines } from "../../layout/layoutTree";
import type { Rect } from "../../layout/layoutTree";
import { Leaf } from "./Leaf";
import { PaneSplitter } from "../../layout/PaneSplitter";
import { resizeSplit } from "../store/pane";
import { workspace } from "../store/workspace";
import { clearRowDrop, dragLabel, dropRowsInto, dropSplit, updateRowDrop } from "../tabs/drag";
import { PATH_MIME } from "../explorer/dnd";
import { DropHint } from "../../ui/shell/DropHint";

/** 窗格容器：叶子平铺 + 分隔条浮在接缝上。
 *
 *  刻意不做递归组件。分屏意味着"某个叶子换了父节点"，递归写法会逼 Solid 把整棵
 *  子树销毁重建——编辑器、滚动位置、撤销栈全跟着丢，还会撞上 Solid 的清理竞态。
 *  这里改成按 id 列出的平铺列表：分屏只是多一个格子，原来的叶子原地不动。 */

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

/** 拖标签时盖在目标叶子半边上的落点示意：松手之后新窗格就长在这一块。 */
function useDropBox(): () => Record<string, string> | null {
  return createMemo(() => {
    const at = dropSplit();
    if (!at) return null;
    const rect = boundsOf(workspace.layout).get(at.leafId);
    if (!rect) return null;

    const horizontal = at.side === "left" || at.side === "right";
    const w = horizontal ? rect.w / 2 : rect.w;
    const h = horizontal ? rect.h : rect.h / 2;
    const x = at.side === "right" ? rect.x + rect.w / 2 : rect.x;
    const y = at.side === "bottom" ? rect.y + rect.h / 2 : rect.y;
    return boxOf({ x, y, w, h });
  });
}

/** 从树里拖文件进编辑区：整块都是落点，语义与拖标签一致。 */
function rowDrop() {
  return {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes(PATH_MIME)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      updateRowDrop(event.clientX, event.clientY);
    },
    onDragLeave: (event: DragEvent) => {
      const to = event.relatedTarget as Node | null;
      if (to && event.currentTarget instanceof Node && event.currentTarget.contains(to)) return;
      clearRowDrop();
    },
    onDrop: (event: DragEvent) => {
      const raw = event.dataTransfer?.getData(PATH_MIME) ?? "";
      if (!raw) return;
      event.preventDefault();
      try {
        const parsed: unknown = JSON.parse(raw);
        const paths = Array.isArray(parsed)
          ? parsed.filter((item): item is string => typeof item === "string")
          : [];
        void dropRowsInto(paths);
      } catch {
        // 不是我们写进去的载荷，忽略
      }
    },
  };
}

export function PaneGrid() {
  const ids = createMemo(() => collectLeaves(workspace.layout).map((leaf) => leaf.id));
  const rects = createMemo(() => boundsOf(workspace.layout));
  const lines = createMemo(() => splitLines(workspace.layout));
  const drop = useDropBox();

  return (
    <div class="ngrid" {...rowDrop()}>
      <For each={ids()}>
        {(id) => (
          <div class="ngrid__cell" style={boxOf(rects().get(id))}>
            <Leaf leafId={id} />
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
            class="ngrid__bar"
            onResize={resizeSplit}
          />
        )}
      </For>

      <Show when={drop()}>
        {(style) => (
          <div class="ngrid__drop" style={style()} aria-hidden="true">
            <DropHint label={dragLabel()} />
          </div>
        )}
      </Show>
    </div>
  );
}

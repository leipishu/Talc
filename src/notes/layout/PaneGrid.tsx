import { For, Show, createMemo } from "solid-js";
import { boundsOf, collectLeaves, splitLines } from "../../layout/layoutTree";
import type { Rect, SplitLine } from "../../layout/layoutTree";
import { Leaf } from "./Leaf";
import { PaneSplitter } from "../../layout/PaneSplitter";
import { resizeSplit } from "../store/pane";
import { workspace } from "../store/workspace";
import { overlayFor } from "../../ui/shell/dropTarget";
import { DropZones } from "../../ui/shell/DropZones";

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

export function PaneGrid() {
  const ids = createMemo(() => collectLeaves(workspace.layout).map((leaf) => leaf.id));
  const rects = createMemo(() => boundsOf(workspace.layout));
  // 分隔条按 id 渲染、几何现取：`splitLines` 每次都产出新对象，按引用进 For
  // 会在每次改比例时销毁重建，拖拽跟着被 onCleanup 收掉（见 PaneSplitter）。
  const lines = createMemo(() => {
    const map = new Map<string, SplitLine>();
    for (const line of splitLines(workspace.layout)) map.set(line.id, line);
    return map;
  });
  const splitIds = createMemo(() => [...lines().keys()]);

  return (
    <div class="ngrid">
      <For each={ids()}>
        {(id) => (
          <div class="ngrid__cell" style={boxOf(rects().get(id))}>
            <Leaf leafId={id} />
            <Show when={overlayFor(id)}>{(target) => <DropZones target={target()} />}</Show>
          </div>
        )}
      </For>

      <For each={splitIds()}>
        {(splitId) => (
          <PaneSplitter
            splitId={splitId}
            line={() => lines().get(splitId)}
            class="ngrid__bar"
            onResize={resizeSplit}
          />
        )}
      </For>
    </div>
  );
}

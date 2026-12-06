import { emptyScene, type SceneElement } from "../../ext/scene";
import { moveBy } from "./canvasGeometry";
import type { ActionCtx } from "./canvasTypes";

function picked(ctx: ActionCtx): Set<number> {
  return new Set(ctx.selected());
}

function selectedElements(ctx: ActionCtx): SceneElement[] {
  const set = picked(ctx);
  return ctx.model.scene().elements.filter((_, index) => set.has(index));
}

export function removeSelected(ctx: ActionCtx): void {
  if (ctx.selected().length === 0) return;
  const set = picked(ctx);
  ctx.model.commit({
    ...ctx.model.scene(),
    elements: ctx.model.scene().elements.filter((_, index) => !set.has(index)),
  });
  ctx.setSelected([]);
}

export function duplicateSelected(ctx: ActionCtx): void {
  if (ctx.selected().length === 0) return;
  const clones = selectedElements(ctx).map((el) => moveBy(el, 16, 16));
  const start = ctx.model.scene().elements.length;
  ctx.model.commit({
    ...ctx.model.scene(),
    elements: [...ctx.model.scene().elements, ...clones],
  });
  ctx.setSelected(clones.map((_, index) => start + index));
}

/** 置顶 / 置底：保持选中项之间的相对顺序，下标跟着换到新位置。 */
export function reorderSelected(ctx: ActionCtx, front: boolean): void {
  if (ctx.selected().length === 0) return;
  const set = picked(ctx);
  const chosen: SceneElement[] = [];
  const rest: SceneElement[] = [];
  for (const [index, el] of ctx.model.scene().elements.entries()) {
    (set.has(index) ? chosen : rest).push(el);
  }
  const offset = front ? rest.length : 0;
  ctx.model.commit({
    ...ctx.model.scene(),
    elements: front ? [...rest, ...chosen] : [...chosen, ...rest],
  });
  ctx.setSelected(chosen.map((_, index) => offset + index));
}

export function nudgeSelected(ctx: ActionCtx, dx: number, dy: number): void {
  if (ctx.selected().length === 0) return;
  const set = picked(ctx);
  ctx.model.commit({
    ...ctx.model.scene(),
    elements: ctx.model
      .scene()
      .elements.map((el, index) => (set.has(index) ? moveBy(el, dx, dy) : el)),
  });
}

export function clearScene(ctx: ActionCtx): void {
  if (ctx.model.scene().elements.length === 0) return;
  ctx.model.commit(emptyScene());
  ctx.setSelected([]);
}

export function selectAll(ctx: ActionCtx): void {
  ctx.setSelected(ctx.model.scene().elements.map((_, index) => index));
}

export function pickColor(ctx: ActionCtx, value: string): void {
  ctx.setColor(value);
  if (ctx.selected().length === 0) return;
  const set = picked(ctx);
  ctx.model.commit({
    ...ctx.model.scene(),
    elements: ctx.model
      .scene()
      .elements.map((el, index) => (set.has(index) ? { ...el, color: value } : el)),
  });
}

export function setLabel(ctx: ActionCtx, value: string): void {
  const index = ctx.selected()[0];
  if (index === undefined || ctx.selected().length !== 1) return;
  // 逐字输入不记历史：否则撤销一次只退一个字
  ctx.model.apply({
    ...ctx.model.scene(),
    elements: ctx.model
      .scene()
      .elements.map((el, i) => (i === index ? { ...el, text: value } : el)),
  });
}

import { createSignal } from "solid-js";
import { t } from "../../../i18n";
import type { CoverImage, CoverIndex } from "../../../ipc";
import { errorText, resizeCoverFile, saveStandardSize } from "./coverActions";

export interface ResizeProps {
  root: string;
  index: CoverIndex;
  image: CoverImage;
  onClose: () => void;
  onDone: () => void;
}

interface ResizeCtx {
  root: string;
  path: string;
  onDone: () => void;
  stdW: () => number;
  stdH: () => number;
  setTargetW: (value: number) => void;
  setTargetH: (value: number) => void;
  setBusy: (value: boolean) => void;
  setError: (value: string) => void;
}

function valid(width: number, height: number): boolean {
  return [width, height].every((value) => Number.isFinite(value) && value >= 16 && value <= 8192);
}

function saveStandard(ctx: ResizeCtx): void {
  if (!valid(ctx.stdW(), ctx.stdH())) {
    ctx.setError(t("covers.sizeInvalid"));
    return;
  }
  ctx.setBusy(true);
  ctx.setError("");
  void saveStandardSize(ctx.root, ctx.stdW(), ctx.stdH())
    .then(() => {
      ctx.setTargetW(ctx.stdW());
      ctx.setTargetH(ctx.stdH());
    })
    .catch((err) => ctx.setError(errorText(err)))
    .finally(() => ctx.setBusy(false));
}

function applyResize(ctx: ResizeCtx, width: number, height: number): void {
  if (!valid(width, height)) {
    ctx.setError(t("covers.sizeInvalid"));
    return;
  }
  ctx.setBusy(true);
  ctx.setError("");
  void resizeCoverFile(ctx.root, ctx.path, width, height)
    .then(() => ctx.onDone())
    .catch((err) => ctx.setError(errorText(err)))
    .finally(() => ctx.setBusy(false));
}

/** 调整封面大小的状态与动作：标准尺寸保存、按标准调整、按手输尺寸调整。 */
export function useResizeCover(props: ResizeProps) {
  const current = () =>
    props.index.folders
      .flatMap((folder) => folder.images)
      .find((item) => item.path === props.image.path) ?? props.image;
  const standard = () => props.index.standard_size;
  const [stdW, setStdW] = createSignal(standard()?.width ?? current().width ?? 1200);
  const [stdH, setStdH] = createSignal(standard()?.height ?? current().height ?? 630);
  const [targetW, setTargetW] = createSignal(standard()?.width ?? current().width ?? 1200);
  const [targetH, setTargetH] = createSignal(standard()?.height ?? current().height ?? 630);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const ctx = (): ResizeCtx => ({
    root: props.root,
    path: props.image.path,
    onDone: props.onDone,
    stdW,
    stdH,
    setTargetW,
    setTargetH,
    setBusy,
    setError,
  });
  const resizeStandard = () => {
    const size = standard();
    if (size) applyResize(ctx(), size.width, size.height);
  };
  return {
    current,
    standard,
    stdW,
    setStdW,
    stdH,
    setStdH,
    targetW,
    setTargetW,
    targetH,
    setTargetH,
    busy,
    error,
    saveStandard: () => saveStandard(ctx()),
    resize: (width: number, height: number) => applyResize(ctx(), width, height),
    resizeStandard,
  };
}

import type { CalloutLabels, RenderLabels } from "../doc/callouts";
import type { ContainerLabels } from "../doc/containers";
import { t } from "./index";

/** 当前界面语言下的提示块标题；与编辑器 widget、预览与复制共用。 */
export function calloutLabels(): CalloutLabels {
  return {
    note: t("callout.note"),
    tip: t("callout.tip"),
    important: t("callout.important"),
    warning: t("callout.warning"),
    caution: t("callout.caution"),
  };
}

export function containerLabels(): ContainerLabels {
  return {
    tip: t("callout.tip"),
    info: t("callout.info"),
    warning: t("callout.warning"),
    danger: t("callout.caution"),
    details: t("callout.details"),
  };
}

/** 预览渲染用的合并文案表。 */
export function renderLabels(): RenderLabels {
  return { ...calloutLabels(), ...containerLabels() };
}

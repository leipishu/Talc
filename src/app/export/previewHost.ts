/** 预览挂载：解析/分页延后一帧，HTML 预览的版式变化只改 CSS 变量。 */

import { createEffect, onCleanup, untrack } from "solid-js";
import { mountPreview, releasePreviewCache, updatePreviewVars } from "./preview";
import type { PreviewProps } from "./previewData";

export function usePreviewHost(
  props: PreviewProps,
  html: () => string,
  getHost: () => HTMLElement | undefined,
): void {
  createEffect(() => {
    const text = html();
    const format = props.format;
    const host = getHost();
    if (!host) return;
    if (!text || format === "md") {
      host.shadowRoot?.replaceChildren();
      return;
    }
    const mode = format === "html" ? "html" : "page";
    const pageNumbers = format === "docx" ? props.options.pageNumbers : false;
    const paper = mode === "page" ? props.options.paper : "a4";
    const marginMm = mode === "page" ? props.options.marginMm : 0;
    const layout =
      mode === "page"
        ? {
            scale: props.options.scale,
            lineHeight: props.options.lineHeight,
            imageWidth: props.options.imageWidth,
          }
        : untrack(() => ({
            scale: props.options.scale,
            lineHeight: props.options.lineHeight,
            imageWidth: props.options.imageWidth,
          }));
    let disposed = false;
    let cleanup: (() => void) | undefined;
    // 让点击/切选项先画完一帧，再开始解析与分页；连续切换时上一帧直接取消
    const frame = requestAnimationFrame(() => {
      const host = getHost();
      if (disposed || !host) return;
      cleanup = mountPreview(host, text, { mode, pageNumbers, paper, marginMm, ...layout });
    });
    onCleanup(() => {
      disposed = true;
      cancelAnimationFrame(frame);
      cleanup?.();
    });
  });

  // HTML 预览只改 CSS 变量：缩放/行高/图片宽度即时生效，不重新渲染也不重解析
  createEffect(() => {
    if (props.format !== "html") return;
    const layout = {
      scale: props.options.scale,
      lineHeight: props.options.lineHeight,
      imageWidth: props.options.imageWidth,
    };
    const current = html();
    const host = getHost();
    if (!host || !current) return;
    updatePreviewVars(host, layout);
  });

  onCleanup(() => releasePreviewCache());
}

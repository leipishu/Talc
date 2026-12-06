import { createEffect } from "solid-js";
import { t } from "../../i18n";

/** 源码模式的实时预览。按需加载 KaTeX：第一次打开公式弹窗才会下载它。 */
export function useMathPreview(value: () => string): (el: HTMLDivElement) => void {
  let box: HTMLDivElement | undefined;
  let token = 0;

  createEffect(() => {
    const tex = value();
    const current = ++token;
    void import("../../ext/katex")
      .then(({ renderMath }) => {
        if (current !== token || !box) return;
        box.innerHTML = tex.trim()
          ? renderMath(tex, true)
          : `<span class="ext-empty">${t("ext.math.empty")}</span>`;
      })
      .catch(() => {
        if (box) box.textContent = tex;
      });
  });

  return (el) => {
    box = el;
  };
}

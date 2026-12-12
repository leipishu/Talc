import { failCard } from "../editor/imageFail";

/** 预览里的图片：加载失败换成占位卡（写明原因、可重载）。
 *
 *  `innerHTML` 每次渲染都会换掉整棵子树，所以每次都要重新扫一遍；
 *  图片可能在挂上 DOM 之前就已经失败（缓存里就是 404），
 *  所以除了 `error` 还要看一次 `complete`。 */
export function hydrateImages(root: HTMLElement): void {
  for (const img of [...root.querySelectorAll("img")]) {
    if (img.dataset.talcImg === "1") continue;
    attach(img, img.getAttribute("src") ?? "");
  }
}

function attach(img: HTMLImageElement, src: string): void {
  img.dataset.talcImg = "1";
  img.loading = "lazy";

  const swap = (): void => {
    const card = failCard({
      src,
      alt: img.alt,
      retry: () => {
        const next = document.createElement("img");
        next.alt = img.alt;
        next.src = src;
        attach(next, src);
        card.replaceWith(next);
      },
    });
    img.replaceWith(card);
  };

  img.addEventListener("error", swap, { once: true });
  if (img.complete && img.naturalWidth === 0) swap();
}

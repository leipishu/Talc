import { assetUrls } from "../editor/assets";
import { failCard } from "../editor/imageFail";
import { applySize } from "../editor/imageLoader";

/** 预览里的图片：加载失败换成占位卡（写明原因、可重载）。
 *
 *  `innerHTML` 每次渲染都会换掉整棵子树，所以每次都要重新扫一遍；
 *  图片可能在挂上 DOM 之前就已经失败（缓存里就是 404），
 *  所以除了 `error` 还要看一次 `complete`。
 *
 *  相对路径按当前文档目录解析（`base`），并保留库根作为回退；
 *  原样的 `src` 记在 `data-talc-src` 上，占位卡与重试都拿它重新算候选。 */
export function hydrateImages(root: HTMLElement, base = "", onMeasure?: () => void): void {
  for (const img of [...root.querySelectorAll("img")]) {
    if (img.dataset.talcImg === "1") continue;
    const raw = img.dataset.talcSrc ?? img.getAttribute("src") ?? "";
    attach(img, raw, base, img.dataset.rootRelative === "1", onMeasure);
  }
}

function retryImage(img: HTMLImageElement, raw: string, rootRelative: boolean): HTMLImageElement {
  const next = document.createElement("img");
  next.alt = img.alt;
  next.className = img.className;
  next.title = img.title;
  next.dataset.talcSrc = raw;
  if (rootRelative) next.dataset.rootRelative = "1";
  next.style.cssText = img.style.cssText;
  applySize(next, img.getAttribute("width"), img.getAttribute("height"));
  return next;
}

function attach(
  img: HTMLImageElement,
  raw: string,
  base: string,
  rootRelative: boolean,
  onMeasure?: () => void,
): void {
  img.dataset.talcImg = "1";
  img.loading = "lazy";
  const urls = assetUrls(raw, { base, rootRelative });
  let index = 0;
  let settled = false;

  img.addEventListener("load", () => onMeasure?.(), { once: true });

  const fail = (): void => {
    if (settled) return;
    index += 1;
    if (index < urls.length) {
      img.addEventListener("error", fail, { once: true });
      img.src = urls[index] ?? raw;
      return;
    }
    settled = true;
    const card = failCard({
      src: raw,
      alt: img.alt,
      base,
      rootRelative,
      retry: () => {
        const next = retryImage(img, raw, rootRelative);
        attach(next, raw, base, rootRelative, onMeasure);
        card.replaceWith(next);
      },
      onMeasure,
    });
    img.replaceWith(card);
    onMeasure?.();
  };

  img.addEventListener("error", fail, { once: true });
  if (urls[index]) img.src = urls[index];
  if (img.complete && img.naturalWidth === 0) fail();
}

import { assetUrls, type AssetLookup } from "./assets";
import { failCard } from "./imageFail";
import { cssLength } from "./htmlTags";

export interface ImageMountOptions extends AssetLookup {
  src: string;
  alt: string;
  /** 原始宽高属性（HTML 写法），会按 CSS 值规范化 */
  width?: string | null;
  height?: string | null;
  title?: string;
  className?: string;
  /** HTML 图片不受编辑器 340px 高度上限约束（功能卡片这类整宽图要完整显示） */
  uncapped?: boolean;
  onMeasure?: () => void;
}

/** 给 `<img>` 套上尺寸。数字补 px，百分比 / em 原样保留；认不出来就不设。 */
export function applySize(img: HTMLElement, width?: string | null, height?: string | null): void {
  const w = cssLength(width);
  const h = cssLength(height);
  if (w) img.style.width = w;
  if (h) img.style.height = h;
}

/** 把一张图片挂进 `host`：按候选路径依次尝试（文档相对 → 库根），
 *  全部失败才换成占位卡；返回重载函数。
 *
 *  图片元素每次重试都重新创建：复用同一个 `<img>` 在部分 WebView 里
 *  不会重新发请求，点了"重载"也还是旧结果。 */
export function mountImage(host: HTMLElement, options: ImageMountOptions): () => void {
  const urls = assetUrls(options.src, {
    base: options.base,
    rootRelative: options.rootRelative,
  });
  let index = 0;

  const show = (): void => {
    const img = document.createElement("img");
    img.alt = options.alt;
    img.loading = "lazy";
    if (options.title) img.title = options.title;
    if (options.className) img.className = options.className;
    if (options.uncapped) img.style.maxHeight = "none";
    applySize(img, options.width, options.height);
    img.addEventListener("load", () => options.onMeasure?.());
    img.addEventListener("error", () => {
      index += 1;
      if (index < urls.length) {
        img.src = urls[index] ?? options.src;
        return;
      }
      host.replaceChildren(
        failCard({
          src: options.src,
          alt: options.alt,
          base: options.base,
          rootRelative: options.rootRelative,
          retry: () => {
            index = 0;
            show();
          },
          onMeasure: options.onMeasure,
        }),
      );
      options.onMeasure?.();
    });
    img.src = urls[index] ?? options.src;
    host.replaceChildren(img);
    options.onMeasure?.();
  };

  show();
  return show;
}

import { assetProbe } from "../ipc";
import { isDesktop } from "../ipc/desktop";
import { t } from "../i18n";
import { assetLabel, assetPathOf, isRemote, type AssetLookup } from "./assets";

/** 加载失败的图片长什么样。
 *
 *  三件事必须说清楚：这里本来有张图、它没加载出来、为什么。
 *  "为什么"不能靠猜——本地文件问一句磁盘（`asset_probe`），网络图片只能
 *  说是网络问题（浏览器不把状态码交给 `img` 的 error 事件）。 */

export interface FailOptions {
  src: string;
  /** 有替代文字就用它当标题，否则退回文件名 */
  alt?: string;
  /** 相对路径按哪篇文档解析（见 `assets.ts`） */
  base?: string | null;
  rootRelative?: boolean;
  /** 重载：调用方负责重建图片元素并换掉这张卡 */
  retry: () => void;
  /** 卡片高度变化后要重新测量（CodeMirror 的高度图） */
  onMeasure?: () => void;
}

async function reasonFor(src: string, lookup: AssetLookup): Promise<string> {
  if (!isRemote(src)) {
    const path = assetPathOf(src, lookup);
    if (path && isDesktop) {
      const size = await assetProbe(path).catch(() => null);
      return size === null ? t("image.fail.missing", { path }) : t("image.fail.broken", { path });
    }
    return t("image.fail.unreachable", { path: path ?? src });
  }
  if (/^data:/i.test(src)) return t("image.fail.data");
  // CSP 的 img-src 只放行 https：http 图片被拦下时不该让用户去查网络
  if (/^http:\/\//i.test(src)) return t("image.fail.insecure");
  return t("image.fail.remote");
}

/** 一张占位卡：图标 + 文件名 + 原因 + 重载按钮。 */
export function failCard(options: FailOptions): HTMLElement {
  const card = document.createElement("span");
  card.className = "imgfail";
  card.title = options.src;

  const icon = document.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = "▧";

  const body = document.createElement("span");
  body.className = "imgfail__text";
  const name = document.createElement("span");
  name.className = "imgfail__name";
  name.textContent = options.alt || assetLabel(options.src) || t("image.title");
  const why = document.createElement("span");
  why.className = "imgfail__why";
  why.textContent = t("image.fail.probing");
  body.append(name, why);

  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "ui-hit ui-btn is-bare is-neutral is-sm imgfail__retry";
  retry.textContent = t("image.fail.retry");
  retry.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    options.retry();
  });

  card.append(icon, body, retry);
  const lookup: AssetLookup = { base: options.base, rootRelative: options.rootRelative };
  void reasonFor(options.src, lookup).then((reason) => {
    why.textContent = reason;
    options.onMeasure?.();
  });
  return card;
}

import { escapeHtml } from "../ext/html";
import { cssLength, ghModeClass } from "../editor/htmlTags";
import { resolveAsset } from "../editor/assets";

/** 预览里的原始 HTML 块：`sanitizeBlock` 之后把 `<img>` 的地址按当前文档
 *  目录解析，尺寸属性转成 CSS（`width="100%"` 浏览器不认），并记下原地址
 *  供 `hydrateImages` 做失败重试与占位卡。 */

const IMG_TAG = /<img\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;

const ENTITIES: Record<string, string> = {
  quot: '"',
  "#39": "'",
  lt: "<",
  gt: ">",
  amp: "&",
};

/** 反解 `sanitizeBlock` 写进属性的转义，拿到真实值再重新拼。 */
function decodeAttr(value: string): string {
  return value.replace(/&(quot|#39|lt|gt|amp);/g, (whole, name: string) => ENTITIES[name] ?? whole);
}

function readAttr(attrs: string, name: string): string {
  const pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = pattern.exec(attrs);
  return decodeAttr(match?.[1] ?? match?.[2] ?? match?.[3] ?? "");
}

function imgTag(attrs: string, base: string | undefined): string {
  const src = readAttr(attrs, "src");
  if (!src) return "";
  const parts = [
    `src="${escapeHtml(resolveAsset(src, { base }))}"`,
    `data-talc-src="${escapeHtml(src)}"`,
  ];
  const alt = readAttr(attrs, "alt");
  if (alt) parts.push(`alt="${escapeHtml(alt)}"`);
  const title = readAttr(attrs, "title");
  if (title) parts.push(`title="${escapeHtml(title)}"`);
  const align = readAttr(attrs, "align");
  if (align) parts.push(`align="${escapeHtml(align)}"`);
  const width = cssLength(readAttr(attrs, "width"));
  const height = cssLength(readAttr(attrs, "height"));
  const style = [width && `width:${width}`, height && `height:${height}`].filter(Boolean);
  if (style.length > 0) parts.push(`style="${style.join(";")}"`);
  const classes = [readAttr(attrs, "class"), ghModeClass(src)].filter(Boolean);
  if (classes.length > 0) parts.push(`class="${escapeHtml(classes.join(" "))}"`);
  parts.push('loading="lazy"');
  return `<img ${parts.join(" ")}>`;
}

export function rewriteHtmlImages(html: string, base?: string): string {
  return html.replace(IMG_TAG, (_whole, attrs: string) => imgTag(attrs, base));
}

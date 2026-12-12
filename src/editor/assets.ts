import { convertFileSrc } from "@tauri-apps/api/core";
import { isDesktop } from "../ipc/desktop";

/** 图片资源根目录（当前库根）。
 *
 *  单独成模块是为了让"设置根目录"这件事不依赖 CodeMirror：
 *  笔记模式的外壳只需要在换库时调一次，不该为了这一行把编辑器拖进首屏。 */

let assetRoot = "";

/** 站点静态目录：`/images` → `static/images`。
 *  博客正文写的是站点根绝对路径（构建后这些目录会被摊平到站点根），
 *  但本地预览得回到仓库里取文件。映射由 `site_asset_dirs` 给，不在这里猜。 */
let prefixes: { url: string; dir: string }[] = [];

export function setAssetRoot(root: string | null): void {
  assetRoot = (root ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
}

export function setAssetPrefixes(
  list: readonly { url: string; path: string }[] | null | undefined,
): void {
  prefixes = (list ?? [])
    .filter((item) => item.url)
    .map((item) => ({
      url: item.url.replace(/\\/g, "/").replace(/\/+$/, ""),
      dir: item.path.replace(/\\/g, "/").replace(/\/+$/, ""),
    }))
    // 长的先试：`/images/icons` 必须排在 `/images` 前面
    .sort((left, right) => right.url.length - left.url.length);
}

/** 远程地址与 data URL：不需要拼库根，也不该被当成文件路径去探测。 */
export function isRemote(src: string): boolean {
  return /^(?:https?:|data:|blob:|asset:)/i.test(src);
}

export function isAbsolutePath(src: string): boolean {
  return /^(?:[a-zA-Z]:[\\/]|[\\/])/.test(src);
}

/** 折叠重复分隔符，但保留 UNC 开头的两个反斜杠。 */
function tidy(path: string): string {
  const unc = path.startsWith("//");
  const body = path.replace(/\/{2,}/g, "/");
  return unc ? `/${body}` : body;
}

/** 站点前缀 → 仓库内相对路径。没命中返回 null。 */
function mapped(src: string): string | null {
  for (const item of prefixes) {
    if (src === item.url) return item.dir;
    if (src.startsWith(`${item.url}/`)) return `${item.dir}${src.slice(item.url.length)}`;
  }
  return null;
}

/** 引用 → 磁盘绝对路径。远程地址返回 null（没有本地文件可查）。 */
export function assetPathOf(src: string): string | null {
  if (isRemote(src)) return null;
  const path = src.replace(/\\/g, "/");
  const local = mapped(path) ?? path;
  return tidy(isAbsolutePath(local) ? local : `${assetRoot}/${local}`);
}

/** 相对路径 → 可加载的地址。远程地址与 data URL 原样返回。 */
export function resolveAsset(src: string): string {
  if (isRemote(src)) return src;
  const path = assetPathOf(src);
  if (!path) return src;
  return isDesktop ? convertFileSrc(path) : path;
}

/** 图片扩展名。文件树据此决定"当图片看"还是"当文本编辑"。 */
const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i;

export function isImagePath(path: string | null | undefined): boolean {
  if (!path) return false;
  return IMAGE_EXT.test(path.split(/[?#]/)[0] ?? path);
}

/** 整条地址的显示版：解百分号转义，但保留 `/`、`?` 这些保留字符的转义。
 *  和 `assetLabel` 一样只用于界面，解析与写回仍用原样的 `src`。 */
export function decodeUrl(src: string): string {
  try {
    return decodeURI(src);
  } catch {
    // 非法转义原样返回
    return src;
  }
}

/** 显示用的文件名：取最后一段、去掉查询串与锚点，再把百分号转义解回来。
 *
 *  图床链接的路径常常是 `04-%E9%94%AE%E5%B8%BD...jpg`，直接摆给用户看是一串
 *  乱码。这里只负责"看起来像什么"——解析路径、写回正文一律用原样的 `src`，
 *  否则真名里带 `%` 的文件会被解坏。 */
export function assetLabel(src: string): string {
  const bare = src.split(/[?#]/)[0] ?? src;
  const name = assetName(bare);
  try {
    const decoded = decodeURIComponent(name);
    // 解出来的可能还带分隔符（`a%2Fb.jpg`）：显示的仍然只是最后一段
    return assetName(decoded);
  } catch {
    // 非法转义（文件名里真有 %）就原样显示
    return name;
  }
}

/** 显示用的文件名：占位符与悬停提示都只写最后一段。 */
export function assetName(src: string): string {
  const path = src.replace(/\\/g, "/").replace(/\/+$/, "");
  const at = path.lastIndexOf("/");
  return at < 0 ? path : path.slice(at + 1);
}

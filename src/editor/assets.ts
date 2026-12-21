import { createSignal } from "solid-js";
import { convertFileSrc } from "@tauri-apps/api/core";
import { isDesktop } from "../ipc/desktop";

/** 图片资源根目录（当前库根）。
 *
 *  单独成模块是为了让"设置根目录"这件事不依赖 CodeMirror：
 *  笔记模式的外壳只需要在换库时调一次，不该为了这一行把编辑器拖进首屏。 */

let assetRoot = "";

/** 资源根与静态目录前缀变化时递增：封面工作台等非编辑器界面据此重新计算图片地址。 */
const [assetVersion, setAssetVersion] = createSignal(0);

export function assetVersionOf(): number {
  return assetVersion();
}

/** 站点静态目录：`/images` → `static/images`。
 *  博客正文写的是站点根绝对路径（构建后这些目录会被摊平到站点根），
 *  但本地预览得回到仓库里取文件。映射由 `site_asset_dirs` 给，不在这里猜。 */
let prefixes: { url: string; dir: string }[] = [];

/** 打开文档时由 Rust 批量验证过的本地图片落点：`src` → 绝对路径。
 *  命中就直接给这一支，不再走 error 重试链；网络图不会进这张表。 */
const preparedImages = new Map<string, string>();

function imageKey(src: string, base: string | null | undefined, rootRelative: boolean): string {
  return `${rootRelative ? "r" : "d"}\u0000${base ?? ""}\u0000${src}`;
}

export function setPreparedImages(
  images: readonly { src: string; base: string; rootRelative: boolean; path: string }[],
): void {
  // 分屏可以同时打开两篇文档：按 (rootRelative, base, src) 累积，不清空，
  // 同名引用在不同目录才不会串台。超出上限丢最早的，避免长会话吃内存。
  for (const image of images) {
    preparedImages.set(imageKey(image.src, image.base, image.rootRelative), image.path);
  }
  while (preparedImages.size > 600) {
    const oldest = preparedImages.keys().next().value;
    if (oldest === undefined) break;
    preparedImages.delete(oldest);
  }
}

export function assetRootOf(): string {
  return assetRoot;
}

export function assetPrefixesOf(): { url: string; path: string }[] {
  return prefixes.map((item) => ({ url: item.url, path: item.dir }));
}

export function setAssetRoot(root: string | null): void {
  assetRoot = (root ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  setAssetVersion((value) => value + 1);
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
  setAssetVersion((value) => value + 1);
}

/** 远程地址与 data URL：不需要拼库根，也不该被当成文件路径去探测。 */
export function isRemote(src: string): boolean {
  return /^(?:https?:|data:|blob:|asset:)/i.test(src);
}

export function isAbsolutePath(src: string): boolean {
  return /^(?:[a-zA-Z]:[\\/]|[\\/])/.test(src);
}

/** 相对路径怎么解析：
 *  - `base` 是当前文档路径；给了就优先按文档所在目录解析；
 *  - `rootRelative` 强制按库根（`![[…]]` 的写法）；
 *  - 两者都没给时退回库根（旧行为）。 */
export interface AssetLookup {
  base?: string | null;
  rootRelative?: boolean;
}

/** 去掉本地路径上的查询串与锚点：`a.svg#gh-light-mode-only` → `a.svg`。
 *  `#` / `?` 不是本地文件名的一部分；GitHub 的明暗后缀只是显示开关。 */
function stripSuffix(src: string): string {
  const at = src.search(/[?#]/);
  return at < 0 ? src : src.slice(0, at);
}

/** 解百分号转义（`a%20b.png` → `a b.png`）。非法转义（文件名里真有 `%`）原样返回。 */
function decodePath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function pushSegment(parts: string[], part: string, rooted: boolean): void {
  if (!part || part === ".") return;
  if (part !== "..") {
    parts.push(part);
    return;
  }
  const last = parts[parts.length - 1];
  if (last && last !== "..") parts.pop();
  else if (!rooted) parts.push(part);
}

/** 规范化 `.` / `..`，保留盘符、前导 `/` 与 UNC 前缀。 */
function normalize(path: string): string {
  const unc = path.startsWith("//");
  const drive = /^[a-zA-Z]:/.test(path) ? path.slice(0, 2) : "";
  const rest = unc || drive ? path.slice(2) : path;
  const absolute = rest.startsWith("/");
  const parts: string[] = [];
  for (const part of rest.split("/")) pushSegment(parts, part, absolute || Boolean(drive));
  const prefix = unc ? "//" : drive ? `${drive}/` : absolute ? "/" : "";
  const body = parts.join("/");
  if (!prefix) return body || ".";
  return `${prefix}${body}`;
}

function dirOf(path: string): string {
  const clean = path.replace(/\\/g, "/");
  const at = clean.lastIndexOf("/");
  if (at < 0) return "";
  if (at === 0) return "/";
  return clean.slice(0, at);
}

/** 站点前缀 → 仓库内相对路径。没命中返回 null。 */
function mapped(src: string): string | null {
  for (const item of prefixes) {
    if (src === item.url) return item.dir;
    if (src.startsWith(`${item.url}/`)) return `${item.dir}${src.slice(item.url.length)}`;
  }
  return null;
}

function rootJoin(rel: string): string {
  return normalize(assetRoot ? `${assetRoot}/${rel}` : `/${rel}`);
}

function docJoin(base: string, rel: string): string {
  const doc = base.replace(/\\/g, "/");
  const dir = dirOf(doc);
  const nested = dir ? `${dir}/${rel}` : rel;
  if (isAbsolutePath(doc)) return normalize(nested);
  return normalize(assetRoot ? `${assetRoot}/${nested}` : `/${nested}`);
}

/** 引用 → 候选磁盘绝对路径（按优先级）。
 *
 *  相对路径先按当前文档所在目录解析，再退回库根：文档在子目录里写
 *  `./img.png` / `../assets/a.png` 是 Markdown 的常规写法，而旧笔记里
 *  按库根写的 `assets/a.png` 也仍然能加载。远程地址返回空数组。 */
export function assetPaths(src: string, lookup: AssetLookup = {}): string[] {
  if (isRemote(src)) return [];
  const raw = stripSuffix(src).replace(/\\/g, "/");
  if (!raw) return [];
  const local = decodePath(raw);

  const prefix = mapped(local);
  if (prefix !== null) return [normalize(assetRoot ? `${assetRoot}/${prefix}` : `/${prefix}`)];
  if (isAbsolutePath(local)) return [normalize(local)];

  const out: string[] = [];
  const escapes = local === ".." || local.startsWith("../");
  if (lookup.base && !lookup.rootRelative) out.push(docJoin(lookup.base, local));
  // `../` 回退到库根会跑出仓库；它本来就只可能是文档相对写法
  const root = escapes ? "" : rootJoin(local);
  if (root && !out.includes(root)) out.push(root);
  if (out.length === 0) out.push(rootJoin(local));
  return out;
}

/** 引用 → 磁盘绝对路径。远程地址返回 null（没有本地文件可查）。 */
export function assetPathOf(src: string, lookup: AssetLookup = {}): string | null {
  return assetPaths(src, lookup)[0] ?? null;
}

/** 引用 → 可加载的候选地址（按优先级）。远程地址与 data URL 原样返回。 */
export function assetUrls(src: string, lookup: AssetLookup = {}): string[] {
  if (isRemote(src)) return [src];
  // Rust 已验证存在的落点优先：一张图一次加载成功，不再逐个候选试错。
  const verified = preparedImages.get(imageKey(src, lookup.base, lookup.rootRelative === true));
  if (verified) return [isDesktop ? convertFileSrc(verified) : verified];
  const paths = assetPaths(src, lookup);
  if (paths.length === 0) return [src];
  return paths.map((path) => (isDesktop ? convertFileSrc(path) : path));
}

/** 相对路径 → 可加载的地址。远程地址与 data URL 原样返回。 */
export function resolveAsset(src: string, lookup: AssetLookup = {}): string {
  return assetUrls(src, lookup)[0] ?? src;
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

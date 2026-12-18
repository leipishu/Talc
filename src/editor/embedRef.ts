import { isImagePath } from "./assets";

/** 一条嵌入引用。图片与笔记是两件事，从"认法"这一层就分开：
 *  图片整段换成 `<img>`，笔记整段换成读进来的正文。
 *
 *  以前两种写法共用一条"当图片处理"的路，`![[某篇笔记]]` 于是变成一张
 *  指向 `.md` 的破图。类型分开之后，误判在编译期就看得见。 */

export interface ImageRef {
  kind: "image";
  from: number;
  to: number;
  /** 原样的地址：解析与写回都用它，不要用显示版 */
  src: string;
  alt: string;
  /** Obsidian 的尺寸写法（`![[图.png|300]]`），像素；没写就是 null */
  width: number | null;
  height: number | null;
  /** `![[…]]` 的目标按库根解析；Markdown 图片按当前文档目录优先 */
  rootRelative: boolean;
}

export interface NoteRef {
  kind: "note";
  from: number;
  to: number;
  /** 目标笔记；空串表示"这一篇"（`![[#小节]]`） */
  target: string;
  /** `#小节`；与 `block` 互斥 */
  heading: string | null;
  /** `#^块标识`；不含 `^` */
  block: string | null;
  /** `|别名`：笔记嵌入不用它显示标题（与 Obsidian 一致），图片那边是尺寸 */
  alias: string | null;
}

export type EmbedRef = ImageRef | NoteRef;

/** `![[…]]` 的三段：目标 / 子路径（`#小节` 或 `#^块`）/ 别名。
 *  与 `talc-index` 的拆法一致：先 `|` 再 `#`，否则别名里的 `#` 会被当成标题。 */
export interface WikiInner {
  target: string;
  sub: string | null;
  alias: string | null;
}

export function splitWikiInner(inner: string): WikiInner {
  const pipe = inner.indexOf("|");
  const body = pipe < 0 ? inner : inner.slice(0, pipe);
  const alias = pipe < 0 ? null : inner.slice(pipe + 1).trim() || null;

  const hash = body.indexOf("#");
  const target = (hash < 0 ? body : body.slice(0, hash)).trim();
  const sub = hash < 0 ? null : body.slice(hash + 1).trim() || null;
  return { target, sub, alias };
}

/** 图片尺寸：`300` 或 `300x200`。不是这个形状就还当替代文字用，
 *  免得把以前写的 `![[图.png|架构图]]` 变成一张没有说明的图。 */
export function imageSize(alias: string | null): { width: number; height: number | null } | null {
  if (!alias) return null;
  const match = /^(\d+)(?:x(\d+))?$/.exec(alias.trim());
  if (!match) return null;
  const width = Number(match[1]);
  if (!width) return null;
  const height = match[2] ? Number(match[2]) : null;
  return { width, height: height && height > 0 ? height : null };
}

/** 一条 `![[…]]`：目标是图片文件就当图片，其余一律交给笔记嵌入。
 *  判据只看扩展名，与索引（`talc-index::resolve`）同一口径。 */
export function embedOfWiki(inner: string, from: number, to: number): EmbedRef {
  const { target, sub, alias } = splitWikiInner(inner);
  if (isImagePath(target)) {
    const size = imageSize(alias);
    return {
      kind: "image",
      from,
      to,
      src: target,
      alt: size ? "" : (alias ?? ""),
      width: size?.width ?? null,
      height: size?.height ?? null,
      rootRelative: true,
    };
  }

  const block = sub?.startsWith("^") ? sub.slice(1).trim() || null : null;
  return {
    kind: "note",
    from,
    to,
    target,
    heading: sub && !block ? sub : null,
    block,
    alias,
  };
}

/** `![说明](路径)` 与 `@image#1:路径`：只有地址，没有尺寸。 */
export function embedOfImage(src: string, alt: string, from: number, to: number): ImageRef {
  return { kind: "image", from, to, src, alt, width: null, height: null, rootRelative: false };
}

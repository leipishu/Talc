import { assetName } from "./assets";

/** 图片落点：目录（相对库根）+ 正文前缀。
 *  博客的前缀由框架决定（`static/images` → `/images`），笔记的是附件目录。 */
export interface AssetTarget {
  dir: string;
  url: string;
}

/** 相对库根的路径 → 正文里的地址。
 *  这些目录构建后都会被摊平到站点根，所以写站点根绝对路径而不是相对路径。 */
export function assetUrl(rel: string, target: AssetTarget): string {
  const name = assetName(rel);
  return target.url ? `${target.url}/${name}` : `/${name}`;
}

/** 博客：标准 markdown。框架只认这个，`![[…]]` 是笔记的写法。 */
export function blogMarkdown(rel: string, target: AssetTarget, alt = ""): string {
  return rel.startsWith("data:") ? `![${alt}](${rel})` : `![${alt}](${assetUrl(rel, target)})`;
}

/** 笔记：双链嵌入，和编辑器里的其它嵌入保持同一种写法。 */
export function noteMarkdown(rel: string, alt = ""): string {
  if (rel.startsWith("data:")) return `![${alt}](${rel})`;
  return alt ? `![[${rel}|${alt}]]` : `![[${rel}]]`;
}

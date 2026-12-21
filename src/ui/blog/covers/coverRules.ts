import type { CoverStatusFilter, CoverView } from "../../../app/covers";
import type { ArticleCover, CoverImage, CoverIndex } from "../../../ipc";

/** 封面相关的纯函数规则：不依赖 i18n、Solid 或 Tauri，单测直接覆盖。 */

export interface RemoteSelection {
  value: string;
  src: string;
  label: string;
}

function usageRank(image: CoverImage, articlePath: string): number {
  if (image.used_by.length === 0) return 0;
  return image.used_by.includes(articlePath) ? 1 : 2;
}

/** 候选排序：未被使用的最前，其次本篇正在用的，最后是别篇在用的；同档按文件名。 */
export function orderedImages(images: CoverImage[], articlePath: string): CoverImage[] {
  return [...images].sort(
    (left, right) =>
      usageRank(left, articlePath) - usageRank(right, articlePath) ||
      left.name.localeCompare(right.name),
  );
}

/** 校验图床 URL：只接受 http(s) 与协议相对地址。 */
export function remoteSelection(input: string): RemoteSelection | null {
  const value = input.trim();
  return /^(https?:)?\/\//i.test(value) ? { value, src: value, label: value } : null;
}

/** 组内第一个可表单写回的封面字段（非点分路径）。 */
export function writableFieldOf(index: CoverIndex, article: ArticleCover): string | null {
  const group = index.groups.find((item) => item.id === article.group);
  const fields = group?.cover_fields ?? ["cover"];
  return fields.find((field) => !field.includes(".")) ?? null;
}

export function togglePath(prev: Set<string>, path: string): Set<string> {
  const next = new Set(prev);
  if (next.has(path)) next.delete(path);
  else next.add(path);
  return next;
}

export function toggleVisible(
  prev: Set<string>,
  visible: ArticleCover[],
  index: CoverIndex,
): Set<string> {
  const selectable = visible.filter((article) => writableFieldOf(index, article));
  const allOn = selectable.length > 0 && selectable.every((article) => prev.has(article.path));
  const next = new Set(prev);
  for (const article of selectable) {
    if (allOn) next.delete(article.path);
    else next.add(article.path);
  }
  return next;
}

export function filterAssignable(
  list: ArticleCover[],
  query: string,
  onlyNone: boolean,
): ArticleCover[] {
  const text = query.trim().toLowerCase();
  return list.filter((article) => {
    if (onlyNone && article.status !== "none") return false;
    if (!text) return true;
    return [article.title, article.path, ...article.tags].join("\n").toLowerCase().includes(text);
  });
}

export interface FocusInput {
  view?: CoverView;
  group?: string;
  status?: CoverStatusFilter;
  query?: string;
  article?: string;
  folder?: string;
  cover?: string;
}

export interface ResolvedFocus {
  view: CoverView | null;
  group: string;
  status: CoverStatusFilter;
  query: string;
  folder: string;
  article: string | null;
  cover: string | null;
}

/** 每次从外部定位都把筛选归位到默认值，避免上一次的「只看失效 / 只看无封面」残留。 */
export function resolveFocus(focus: FocusInput): ResolvedFocus {
  const view = focus.view ?? (focus.article ? "articles" : focus.cover ? "covers" : null);
  return {
    view,
    group: focus.group ?? "all",
    status: focus.status ?? "all",
    query: focus.query ?? "",
    folder: focus.folder ?? "all",
    article: focus.article ?? null,
    cover: focus.cover ?? null,
  };
}

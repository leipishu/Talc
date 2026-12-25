import { groupLocalePairs } from "../../app/locale";
import type { Article } from "../../ipc";

/** 行高必须与 CSS 的 `.art-item` / `.art-group` 一致（panels.css）；
 *  虚拟滚动的位移、可见区间与总高度全靠它换算。 */
export const ROW = 28;

export interface LibraryGroup {
  id: string;
  label: string;
  items: Article[];
}

export type LibraryRow =
  | { kind: "group"; id: string; label: string; count: number; open: boolean }
  | {
      kind: "locale";
      /** 翻译键，同时用作展开状态的键 */
      key: string;
      /** 逻辑页面的标题，取默认语言版本的标题 */
      title: string;
      /** 全部语言版本，默认语言在前 */
      articles: Article[];
      open: boolean;
    }
  | { kind: "article"; article: Article; depth: number };

/** 分组拍平成一列：分组头自己占一行，收起的组只留那一行。
 *
 *  同一篇的多语言版本收成一个语言组：组头是逻辑页面标题（点击打开全部语言版本），
 *  展开后列出全部语言的文件（含默认语言本体），子行缩进一层。
 *  `localeOpen` 由列表决定每个语言组当前是否展开。 */
export function flattenLibrary(
  groups: LibraryGroup[],
  closed: Set<string>,
  localeOpen: (key: string, total: number) => boolean = () => false,
): LibraryRow[] {
  const out: LibraryRow[] = [];
  for (const group of groups) {
    const entries = groupLocalePairs(group.items);
    if (entries.length === 0) continue;
    const open = !closed.has(group.id);
    out.push({ kind: "group", id: group.id, label: group.label, count: entries.length, open });
    if (!open) continue;
    for (const entry of entries) {
      if (entry.siblings.length === 0) {
        out.push({ kind: "article", article: entry.primary, depth: 0 });
        continue;
      }
      const articles = [entry.primary, ...entry.siblings];
      const expanded = localeOpen(entry.key, articles.length);
      out.push({
        kind: "locale",
        key: entry.key,
        title: entry.primary.title,
        articles,
        open: expanded,
      });
      if (!expanded) continue;
      for (const article of articles) {
        out.push({ kind: "article", article, depth: 1 });
      }
    }
  }
  return out;
}

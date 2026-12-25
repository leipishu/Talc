import { relativeTo } from "./paths";

/** 双语站点里的同一篇内容：`en/guide/faq.md` 与 `guide/faq.md` 共用翻译键 `guide/faq.md`。
 *
 *  这里只做路径层面的识别（语言目录前缀或 `.en.md` 这类文件名后缀），不读站点配置；
 *  识别的用途有两个：列表里给非默认语言的版本一枚语言标签，以及把同一篇的
 *  中英文版本排在一起。 */

/** 常见文档语言代码。刻意不收录 `no` / `is` / `do` 这类容易撞上普通目录名的短词。 */
const LOCALE_CODES = new Set([
  "en",
  "zh",
  "ja",
  "ko",
  "fr",
  "de",
  "es",
  "pt",
  "ru",
  "it",
  "nl",
  "ar",
  "vi",
  "th",
  "tr",
  "pl",
  "uk",
  "cs",
  "sv",
  "da",
  "fi",
  "nb",
  "el",
  "he",
  "ro",
  "hu",
  "bg",
  "ca",
  "sk",
  "sl",
  "hr",
  "sr",
  "ms",
  "tl",
  "fa",
  "ur",
  "bn",
  "ta",
  "te",
  "ml",
  "sw",
]);

export interface LocaleInfo {
  /** 小写语言代码，如 `en`、`zh-cn` */
  code: string;
  /** 行尾标签：中文 / EN / JA… */
  label: string;
  /** 去掉语言标记后的翻译键，同一篇的不同语言共用 */
  key: string;
}

function isLocale(code: string): boolean {
  const lower = code.toLowerCase();
  if (!/^[a-z]{2}(?:-[a-z0-9]{2,4})?$/.test(lower)) return false;
  return LOCALE_CODES.has(lower.split("-")[0]);
}

function labelOf(code: string): string {
  const base = code.split("-")[0];
  return base === "zh" ? "中文" : base.toUpperCase();
}

/** 路径里的语言标记；没有则返回 null（默认语言）。 */
export function localeOf(path: string): LocaleInfo | null {
  const parts = path.replace(/\\/g, "/").split("/");
  if (parts.length > 1 && isLocale(parts[0])) {
    const code = parts[0].toLowerCase();
    return { code, label: labelOf(code), key: parts.slice(1).join("/") };
  }
  const file = parts[parts.length - 1] ?? "";
  const match = /^(.*)\.([a-zA-Z]{2}(?:-[a-zA-Z0-9]{2,4})?)\.(mdx?)$/i.exec(file);
  if (match && isLocale(match[2])) {
    const code = match[2].toLowerCase();
    parts[parts.length - 1] = `${match[1]}.${match[3]}`;
    return { code, label: labelOf(code), key: parts.join("/") };
  }
  return null;
}

function localeCompare(a: string, b: string): number {
  const la = localeOf(a);
  const lb = localeOf(b);
  if (!la && !lb) return 0;
  if (!la) return -1;
  if (!lb) return 1;
  return la.code.localeCompare(lb.code);
}

/** 路径的翻译键；没有语言标记时就是路径本身。 */
export function translationKeyOf(path: string): string {
  return localeOf(path)?.key ?? path;
}

/** 非默认语言版本的标签；`path` 可以是绝对路径，传入仓库根后按仓库相对路径识别。 */
export function localeLabel(path: string | null | undefined, root?: string | null): string | null {
  if (!path) return null;
  const relative = root ? relativeTo(root, path) : path;
  return localeOf(relative)?.label ?? null;
}

interface LocaleItem {
  path: string;
}

export interface LocaleGroup<T extends LocaleItem> {
  key: string;
  /** 默认语言优先；没有默认语言时取排序后的第一个语言版本 */
  primary: T;
  /** 同一篇的其他语言版本，按语言代码排序 */
  siblings: T[];
}

/** 按翻译键把同一篇的不同语言版本收成一组。组的先后按首次出现的位置。 */
export function groupLocalePairs<T extends LocaleItem>(items: T[]): LocaleGroup<T>[] {
  const buckets = new Map<string, T[]>();
  const order: string[] = [];
  for (const item of items) {
    const key = translationKeyOf(item.path);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else {
      buckets.set(key, [item]);
      order.push(key);
    }
  }
  return order.map((key) => {
    const bucket = buckets.get(key) ?? [];
    if (bucket.length > 1) bucket.sort((a, b) => localeCompare(a.path, b.path));
    const [primary, ...siblings] = bucket;
    return { key, primary: primary as T, siblings };
  });
}

/** 把同一翻译键的文章排在一起，默认语言在前，其余按语言代码排序。
 *  没有对应译文的条目保持原顺序；组的先后按成员第一次出现的位置。 */
export function orderLocalePairs<T extends LocaleItem>(items: T[]): T[] {
  return groupLocalePairs(items).flatMap((group) => [group.primary, ...group.siblings]);
}

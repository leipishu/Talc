import type { MessageKey } from "../i18n";

/** front-matter 字段的类型，决定面板上用什么控件编辑。
 *  markdown 里的值永远是字符串，类型只服务于"给什么样的输入框"。 */
export type FieldKind = "text" | "longtext" | "date" | "list" | "flag" | "number";

export interface FieldSpec {
  key: string;
  /** 通用字段有译文；站点特有字段直接用原键名，避免把 `sidebar_position` 翻错 */
  label?: MessageKey;
  kind: FieldKind;
  /** 基本字段：即使文档里还没有也常驻显示，方便一键补上 */
  core?: boolean;
}

/** 未识别站点 / 自定义目录时的一套通用字段。 */
const GENERIC: FieldSpec[] = [
  { key: "title", label: "props.title", kind: "text", core: true },
  { key: "date", label: "meta.date", kind: "date", core: true },
  { key: "draft", label: "meta.draft", kind: "flag", core: true },
  { key: "tags", label: "meta.tags", kind: "list", core: true },
  { key: "categories", label: "meta.categories", kind: "list", core: true },
  { key: "updated", label: "props.updated", kind: "date" },
  { key: "description", label: "props.description", kind: "longtext" },
  { key: "summary", label: "props.summary", kind: "longtext" },
  { key: "slug", label: "props.slug", kind: "text" },
  { key: "author", label: "props.author", kind: "text" },
  { key: "cover", label: "props.cover", kind: "text" },
  { key: "weight", label: "props.weight", kind: "number" },
  { key: "series", label: "props.series", kind: "list" },
  { key: "keywords", label: "props.keywords", kind: "list" },
];

/** 每种静态站点生成器实际读的字段。顺序即面板顺序。 */
const SITES: Record<string, FieldSpec[]> = {
  vitepress: [
    { key: "title", label: "props.title", kind: "text", core: true },
    { key: "date", label: "meta.date", kind: "date", core: true },
    { key: "tags", label: "meta.tags", kind: "list", core: true },
    { key: "categories", label: "meta.categories", kind: "list", core: true },
    { key: "description", label: "props.description", kind: "longtext" },
    { key: "order", kind: "number" },
    { key: "outline", kind: "flag" },
    { key: "sidebar", kind: "flag" },
    { key: "layout", kind: "text" },
  ],
  astro: [
    { key: "title", label: "props.title", kind: "text", core: true },
    { key: "pubDate", kind: "date", core: true },
    { key: "draft", label: "meta.draft", kind: "flag", core: true },
    { key: "tags", label: "meta.tags", kind: "list", core: true },
    { key: "updatedDate", kind: "date" },
    // 有的 Astro 模板用 date 而不是 pubDate，存在时按日期编辑
    { key: "date", label: "meta.date", kind: "date" },
    { key: "description", label: "props.description", kind: "longtext" },
    { key: "categories", label: "meta.categories", kind: "list" },
    { key: "authors", kind: "list" },
    { key: "heroImage", kind: "text" },
    { key: "cover", label: "props.cover", kind: "text" },
    { key: "lang", kind: "text" },
  ],
  hugo: [
    { key: "title", label: "props.title", kind: "text", core: true },
    { key: "date", label: "meta.date", kind: "date", core: true },
    { key: "draft", label: "meta.draft", kind: "flag", core: true },
    { key: "tags", label: "meta.tags", kind: "list", core: true },
    { key: "categories", label: "meta.categories", kind: "list", core: true },
    { key: "lastmod", kind: "date" },
    { key: "description", label: "props.description", kind: "longtext" },
    { key: "summary", label: "props.summary", kind: "longtext" },
    { key: "series", label: "props.series", kind: "list" },
    { key: "keywords", label: "props.keywords", kind: "list" },
    { key: "slug", label: "props.slug", kind: "text" },
    { key: "weight", label: "props.weight", kind: "number" },
    { key: "author", label: "props.author", kind: "text" },
    { key: "cover", label: "props.cover", kind: "text" },
    { key: "toc", kind: "flag" },
    { key: "math", kind: "flag" },
    { key: "aliases", kind: "list" },
  ],
  hexo: [
    { key: "title", label: "props.title", kind: "text", core: true },
    { key: "date", label: "meta.date", kind: "date", core: true },
    { key: "tags", label: "meta.tags", kind: "list", core: true },
    { key: "categories", label: "meta.categories", kind: "list", core: true },
    { key: "updated", label: "props.updated", kind: "date" },
    { key: "excerpt", kind: "longtext" },
    { key: "permalink", kind: "text" },
    { key: "layout", kind: "text" },
    { key: "comments", kind: "flag" },
    { key: "toc", kind: "flag" },
    { key: "top", kind: "number" },
  ],
  vuepress: [
    { key: "title", label: "props.title", kind: "text", core: true },
    { key: "date", label: "meta.date", kind: "date", core: true },
    { key: "tags", label: "meta.tags", kind: "list", core: true },
    { key: "categories", label: "meta.categories", kind: "list", core: true },
    { key: "description", label: "props.description", kind: "longtext" },
    { key: "permalink", kind: "text" },
    { key: "order", kind: "number" },
    { key: "shortTitle", kind: "text" },
    { key: "article", kind: "flag" },
    { key: "star", kind: "number" },
    { key: "sticky", kind: "number" },
  ],
  docusaurus: [
    { key: "title", label: "props.title", kind: "text", core: true },
    { key: "date", label: "meta.date", kind: "date", core: true },
    { key: "draft", label: "meta.draft", kind: "flag", core: true },
    { key: "tags", label: "meta.tags", kind: "list", core: true },
    { key: "description", label: "props.description", kind: "longtext" },
    { key: "slug", label: "props.slug", kind: "text" },
    { key: "keywords", label: "props.keywords", kind: "list" },
    { key: "authors", kind: "list" },
    { key: "image", kind: "text" },
    { key: "sidebar_label", kind: "text" },
    { key: "sidebar_position", kind: "number" },
    { key: "hide_title", kind: "flag" },
    { key: "hide_table_of_contents", kind: "flag" },
  ],
};

/** 站点 id 来自 Rust 侧的 detect_site；未识别时退回通用字段。 */
export function fieldsForSite(siteId: string | null | undefined): FieldSpec[] {
  if (!siteId) return GENERIC;
  return SITES[siteId] ?? GENERIC;
}

/** 文档里已有、但不在站点字段表里的键：按普通文本编辑。 */
export function specOf(siteId: string | null | undefined, key: string): FieldSpec {
  return (
    fieldsForSite(siteId).find((spec) => spec.key === key) ?? {
      key,
      kind: "text",
    }
  );
}

# RFC-0011 · 站点画像：从「识别框架」到「读懂仓库」

- 状态：草案（待评审）
- 日期：2026-12-10
- 影响面：`talc-site`（新增 3 个模块）、`src/doc/fields.ts` 改为 profile 驱动、`src/ui/blog/*`、
  `src/ui/settings/sections/Blog.tsx`、IPC 契约、i18n
- 关联：ADR-0004（站点主题预览）、ADR-0008（Rust 边界）、ADR-0011（索引）
- 基准：各框架 2026-12 官方文档（Hugo v0.172、Hexo 8、VitePress 1.x、VuePress 2、
  Docusaurus 3.10、Astro 5）

---

## 0. 结论摘要

1. **现状只有「识别」，没有「理解」。** `SiteProfile` 是 5 个字段的常量
   （`id / name / content_roots / front_matter / marker`），它只够在侧栏显示四行；
   而新建文章的模板、属性面板的字段表、目录的分组标题全是写死的，与识别结果无关。
2. **配置面远不止 front-matter。** 六个框架里，真正决定站点行为的文件有六类：
   站点配置、目录描述符、数据文件、主题配置、翻译表、内容模板。本 RFC 把它们统一成
   「配置文件清单 + 解析策略」，而不是逐个框架写死逻辑。
3. **只有 2/6 的框架用 YAML/TOML 做主配置。** Hugo（TOML/YAML）、Hexo（YAML）可结构化读写；
   VitePress / VuePress / Docusaurus / Astro 的主配置是 `.ts` / `.js`，**只能只读提取 + 打开原文**。
   这是本方案最重要的一条边界，不做「假装能改」的界面。
4. **目录标题有四种来源，必须抽成 `SectionDescriptor`。** Hugo 的 `_index.md`、
   Docusaurus 的 `_category_.yml`、VitePress/VuePress 的 `index.md` / `README.md`、
   Astro 的「无」（退回目录名）。文件区按目录分组时显示的是描述符里的标题与顺序，
   描述符文件本身作为「目录配置」而非文章出现。
5. **字段表改为推导，不再手抄。** Astro 从 `content.config.ts` 的 zod schema 推、
   Hugo 从 `taxonomies` + `archetypes` 推、其余从内置画像推；`fields.ts` 只保留兜底。
6. **新建文章按框架出模板。** Hugo `archetypes/*.md`、Hexo `scaffolds/*.md` 是现成的模板机制；
   Astro 按 schema 生成字段；VitePress / Docusaurus 按画像默认值生成。
7. **表单不等于引导。** 每个可编辑键都要有中文标签、一句「它决定什么」、一个示例值，
   危险键还要说明改错会怎样。文案按框架各自维护（`config.<id>.*`，以官方文档为准）；
   未收录的键显示原键名，不显示解释，不阻塞。
8. **写回一律「行级补丁」，不做整文件重序列化。** 与 `doc/frontmatter.ts` 同一思路：
   只改命中的那一行，注释、键序、引号原样保留；改不动就退化为「打开原文」。

预计工作量 **23–29 人日**（单人、熟悉本仓库；不含视觉稿）。

---

## 1. 现状与差距

| 能力     | 现状                                              | 代码位置                        | 差距                                  |
| -------- | ------------------------------------------------- | ------------------------------- | ------------------------------------- |
| 框架识别 | 6 个探测器 + custom 兜底，按优先级取第一个命中    | `talc-site/src/lib.rs`          | 不读配置，不区分 blog / docs 两种内容 |
| 内容根   | 常量数组，如 Hugo 恒为 `content`                  | 同上                            | 不认 `module.mounts`、`source_dir`    |
| 属性字段 | 6 张手写表 + 通用兜底                             | `src/doc/fields.ts`             | 与框架真实字段有错配（见附录 A）      |
| 新建文章 | 固定写 `title/date/lastmod/tags/categories/draft` | `talc-site/src/new_article.rs`  | 对 5/6 的框架是错的字段               |
| 文章分类 | 按命名与打分归为 post / page / meta               | `talc-site/src/articles/mod.rs` | 不看目录语义，`_index.md` 被当文章    |
| 博客配置 | 仅 `articleDir` + `draft`，存 localStorage        | `src/app/blogConfig.ts`         | 与仓库真实配置完全脱节                |
| 站点面板 | 四行只读                                          | `src/ui/blog/SitePanel.tsx`     | 不可操作                              |
| 发布检查 | 只检查单个文档（链接、图片、标题层级）            | `talc-site/src/check.rs`        | 无站点级检查                          |

结论：**识别结果目前只用于展示，没有进入任何写入路径。** 这是本 RFC 要补的主线。

---

## 2. 配置面盘点（以官方文档为准）

### 2.1 总表

| 框架       | 站点配置                                          | 目录描述符                         | 数据 / 主题配置                                          | 内容模板          | 主格式    | 可写性      |
| ---------- | ------------------------------------------------- | ---------------------------------- | -------------------------------------------------------- | ----------------- | --------- | ----------- |
| Hugo       | `hugo.{toml,yaml,json}`、`config/_default/*.yaml` | `content/**/_index.md`、`index.md` | `data/*.yaml`、`i18n/*.yaml`、`themes/<t>/hugo.toml`     | `archetypes/*.md` | TOML/YAML | 全部可写    |
| Hexo       | `_config.yml`                                     | `source/<dir>/index.md`（页面）    | `_config.<theme>.yml`、`_data/*.yml`、主题 `_config.yml` | `scaffolds/*.md`  | YAML      | 全部可写    |
| VitePress  | `.vitepress/config.{ts,mts,js}`                   | `index.md` 的 front-matter         | `.vitepress/data/*.data.js`、`theme/index.ts`            | 无                | TS/JS     | 只读 + 打开 |
| VuePress   | `.vuepress/config.{ts,js}`                        | `README.md` / `index.md`           | `themeConfig.blog`（主题插件）、`public/`                | 无                | TS/JS     | 只读 + 打开 |
| Docusaurus | `docusaurus.config.{js,ts}`、`sidebars.{js,ts}`   | `_category_.{json,yml}`            | `blog/tags.yml`、`blog/authors.yml`、`i18n/<locale>/`    | 无                | JS/JSON   | 部分可写    |
| Astro      | `astro.config.{mjs,ts}`、`src/content.config.ts`  | 无                                 | `src/data/*.{yaml,json}`、`src/consts.ts`（模板自定）    | 无                | TS        | schema 只读 |

### 2.2 Hugo

**站点配置。** `hugo.toml` / `hugo.yaml` / `hugo.json` 三选一；也支持拆到 `config/_default/`
下的 `hugo.yaml`、`params.yaml`、`menus.yaml`、`languages.yaml`、`markup.yaml`、`module.yaml`。
顶层键里对写作有直接影响的是：

| 键                                 | 作用                                   | 是否值得做成表单    |
| ---------------------------------- | -------------------------------------- | ------------------- |
| `baseURL` / `title` / `theme`      | 站点地址、标题、主题                   | 是（只读展示 + 改） |
| `taxonomies`                       | 声明 `tag→tags`、`category→categories` | 是（决定字段表）    |
| `menus.main[]`                     | `name / pageRef / url / weight`        | 是                  |
| `params`                           | 主题参数（`author`、`description`…）   | 按主题白名单        |
| `permalinks`                       | 按 section 定义 URL 模板               | 是（高风险提示）    |
| `markup.goldmark.renderer.unsafe`  | 是否允许内联 HTML                      | 是                  |
| `pagination.pagerSize` / `outputs` | 分页与输出格式                         | 是                  |
| `module.mounts`                    | 内容目录重映射                         | 只读（影响内容根）  |
| `cascade`                          | 站点级默认 front-matter                | 只读（结构复杂）    |

**目录描述符。** 这是 Hugo 与其它框架最大的差别，必须精确建模：

- `content/<section>/_index.md` 是 **branch bundle**，`kind = section`，带 `title`、`linkTitle`、
  `weight`、`cascade`、`build`、`outputs`、`menu`、`aliases`，可含页面资源，也可含子页面。
- `content/<section>/<post>/index.md` 是 **leaf bundle**，`kind = page`，是**文章**而不是目录；
  它所在目录里的图片是页面资源（`.Resources`）。
- `content/_index.md` 是首页；`content/tags/_index.md` 与 `content/tags/<term>/_index.md`
  是分类法列表页与术语页，同样有 `title` / `weight`，也应作为「目录标题」显示。
- `cascade` 可带 `target`（`path` / `kind` / `environment` / `sites`），把默认值下发给后代；
  支持数组形式对不同目标下发不同值。这是「目录级默认值」的天然载体。
- `headless: true` 只对 leaf bundle 有效，等价于 `build.render = never` + `list = never`。

**数据与主题。** `data/*.yaml`（模板里 `.Site.Data.x`）、`i18n/*.yaml`（翻译表）、
`themes/<name>/hugo.toml`（主题默认参数，站点配置覆盖它）。常见主题的参数落点：
PaperMod 的 `params.homeInfoParams` / `profileMode` / `socialIcons`、Stack 的
`params.sidebar` / `widgets`、Blowfish 的 `params.author` / `colorScheme`。

**模板。** `archetypes/default.md` 与 `archetypes/<type>.md`，`hugo new content posts/x.md`
时替换 `{{ .Date }}`、`{{ .File.ContentBaseName }}` 等。默认模板长这样：

```yaml
---
title: "{{ replace .File.ContentBaseName "-" " " | title }}"
date: {{ .Date }}
draft: true
---
```

### 2.3 Hexo

**站点配置 `_config.yml`**：`url` / `root` / `permalink` / `source_dir` / `public_dir` /
`new_post_name` / `default_layout` / `post_asset_folder` / `index_generator.per_page` /
`highlight` 与 `prismjs` / `theme` / `deploy` / `language` / `timezone`。

**主题配置**：Hexo 5 起支持把主题配置外置到站点根的 `_config.<theme>.yml`
（如 `_config.next.yml`、`_config.butterfly.yml`），优先级高于 `themes/<t>/_config.yml`。
这是 Hexo 用户改得最多的文件，也是唯一「值得做完整表单」的主题配置。

**目录描述符**：Hexo 没有 section 概念。`source/<dir>/index.md` 是一个独立页面（`layout: page`），
它只描述「这个 URL 下有一页」，不影响同目录其它文章。分类完全由 front-matter 的
`categories` 决定，且 `categories` 是**层级**（`[Sports, Baseball]`），`tags` 是平级。
这一点直接影响 UI：分类选择器要做成树，标签选择器是扁平多选。

**资源目录陷阱**：开启 `post_asset_folder: true` 后，`hexo new` 会生成
`source/_posts/foo.md` + `source/_posts/foo/`。这个目录是**文章的资源包**，不是分节。
目录视图必须靠「同名 `.md` 是否存在」来排除它。

**模板**：`scaffolds/post.md`、`page.md`、`draft.md`，变量为 `{{ title }}`、`{{ date }}`、
`{{ layout }}`。新建文章应优先读它，而不是我们内置的字符串。

**数据**：`_data/*.yml`（模板里 `site.data.x`），常用于友链、导航、社交图标。

### 2.4 VitePress

**配置是 TypeScript**：`.vitepress/config.{ts,mts,js}`，导出 `defineConfig({...})`。
关键结构：`title` / `description` / `lang` / `base` / `cleanUrls` / `lastUpdated` /
`srcExclude` / `rewrites` / `head` / `sitemap` / `markdown` / `themeConfig`。
`themeConfig` 里与写作相关的是 `nav`、`sidebar`、`outline`、`search`、`socialLinks`、
`footer`、`editLink`、`logo`。

**sidebar 是核心，也是最难编辑的**：单数组形式是一个侧栏；对象形式按路径前缀给不同侧栏
（`'/guide/': [...]`）。每个分组支持 `text` / `items` / `collapsed` / `base`，嵌套上限 6 层。
`base` 可以给组内所有 `link` 自动加前缀。**这意味着「目录标题」在 VitePress 里有两份来源**：
`index.md` 的 `title`，以及 sidebar 里手写的 `text`。二者不一致时用户看到的是 sidebar 的。

**目录描述符**：`index.md` 的 front-matter，可用键包括 `title`、`titleTemplate`、
`layout`（`doc` / `home` / `page`）、`sidebar`（`false` 或数组覆盖）、`aside`、`outline`、
`lastUpdated`、`editLink`、`prev` / `next`、`footer`、`pageClass`。
`layout: home` 时还有 `hero`（`name` / `text` / `tagline` / `image` / `actions`）与
`features`（`icon` / `title` / `details` / `link`）。

**数据**：`.vitepress/data/*.data.js`（构建期数据加载器），`.vitepress/theme/index.ts` 扩展主题。
两者都是 JS，只读。

**主题**：默认主题靠 CSS 变量定制（`--vp-c-brand-1`、`--vp-home-hero-name-color`），
在 `.vitepress/theme/styles/` 里覆盖。没有 YAML 主题配置——这是 VitePress 的取舍。

### 2.5 VuePress

**配置**：`.vuepress/config.{ts,js}`，`themeConfig.navbar` / `sidebar` / `locales`。
目录索引页是 `README.md`（v1 惯例保留）或 `index.md`，两者都会被映射成该目录的 `index.html`。

**front-matter**：`home: true` 触发首页布局，配套 `heroImage` / `heroText` / `tagline` /
`actions`（`{ text, link, type }`，v1 的 `actionText` / `actionLink` 已不推荐）/
`features`（`{ title, details }`）/ `footer`。页面级还有 `navbar: false`、`sidebar`
（`false` / `'auto'` / `'heading'` / 数组）、`sidebarDepth`、`editLink`、`lastUpdated`、
`contributors`、`prev` / `next`、`pageClass`。

**博客能力来自插件而非核心**：`@vuepress/plugin-blog` 与 `vuepress-theme-hope` 提供
`article`、`star`、`sticky`、`category`、`tag`、`timeline` 等字段，
配置在 `themeConfig.blog` / `themeConfig.blogLocales` 里。这些是「主题配置」而不是核心字段，
字段表必须按主题存在与否开关，否则会给不用博客插件的站点塞一堆无效键。

### 2.6 Docusaurus

**配置**：`docusaurus.config.{js,ts}`（`title` / `url` / `baseUrl` / `favicon` / `i18n` /
`presets` / `themeConfig`：`navbar`、`footer`、`colorMode`、`prism`、`algolia`），
`sidebars.{js,ts}`（`{ type: 'autogenerated', dirName: '.' }` 从目录生成侧栏）。

**目录描述符 `_category_.{json,yml}`**：这是 Docusaurus 独有的、最适合做「目录标题」的文件。
字段为 `label`、`position`、`className`、`collapsed`、`collapsible`、`key`、`customProps`、
`link`（`{ type: 'doc', id }` 或 `{ type: 'generated-index', title }`，`null` 表示不生成索引页）。
文档项自身的侧栏元数据在 front-matter 里：`sidebar_label`、`sidebar_position`、
`sidebar_class_name`、`sidebar_key`、`sidebar_custom_props`。
另有数字前缀约定（`01-Intro.md`），默认会从标题、id、URL 里剥掉。

**退化规则**：一个目录里如果只有一个索引页（`index.md` / `README.md` / 与目录同名的 `.md`），
该目录会退化成**链接**而不是分类。目录视图不能给它画分组。

**blog 与 docs 是两套内容插件**，字段不同：`blog/` 用 `title` / `slug` / `authors` / `tags` /
`date` / `image` / `image_alt` / `hide_table_of_contents` / `draft` / `keywords` / `description` /
`format`；`docs/` 用 `sidebar_*` / `hide_title` / `hide_table_of_contents` / `pagination_*`。
画像必须区分「这个根是 blog 还是 docs」，否则属性面板会给出错误字段。

**数据**：`blog/authors.yml`（作者表，`name` / `title` / `url` / `image_url` / `page`）、
`blog/tags.yml`（`label` / `permalink` / `description`）。两者都是 YAML，且是**引用源**：
front-matter 里的 `authors: [slorber]` 与 `tags: [releases]` 指向它们。可以做「引用完整性检查」。

### 2.7 Astro

**配置**：`astro.config.{mjs,ts}`（`site` / `base` / `integrations` / `markdown` / `i18n` /
`redirects` / `image`）。**schema 在 `src/content.config.ts`**（Astro 5 起的正式路径；
旧项目仍是 `src/content/config.ts`，两者都要探测），用 `defineCollection({ loader, schema })`
声明，`loader: glob({ base, pattern })` 把集合映射到目录。

**这是六个框架里唯一能「读出字段表」的**：schema 是 zod 对象，键名与类型（`z.string()`、
`z.coerce.date()`、`z.array(z.string())`、`.optional()`、`reference()`）都能静态提取，
直接映射成属性面板的控件类型。代价是要解析 TS——用受限的词法扫描而不是完整 AST。

**目录描述符**：没有。目录只是集合的物理分组，标题只能退回 `index.md` 的 `title` 或目录名。
排序靠文件名前缀或 front-matter 里的日期。这一点要在 UI 上说明，不要假装有。

**数据**：`src/data/*.{yaml,json}`、`src/consts.ts`（Astro Paper 的 `SITE` 配置）、
`src/config.ts`（Astro Nano）。后两者是主题私有的，不能通用建模，只做「发现并打开」。

### 2.8 共性结论

1. **格式分布决定可写性。** 主配置：Hugo 3 种（TOML/YAML/JSON）、Hexo 1 种（YAML）、
   其余 4 个是 JS/TS。可写面集中在 Hugo 与 Hexo。
2. **目录描述符有 4 种形态**：`_index.md`（Hugo）、`_category_.yml`（Docusaurus）、
   `index.md` / `README.md`（VitePress、VuePress、Hexo 页面）、无（Astro）。
   抽象成一个 `SectionDescriptor`，字段只有 `title` / `order` / `collapsed` / `defaults` / `source`。
3. **主题配置没有统一入口。** Hugo 在 `params`，Hexo 在 `_config.<theme>.yml`，
   VitePress 在 `themeConfig` + CSS 变量，VuePress 在 `themeConfig` + 插件，
   Docusaurus 在 `themeConfig`，Astro 在主题私有文件。只能「按主题白名单」做，不能通吃。
4. **资源包与分节必须区分。** Hugo leaf bundle、Hexo `post_asset_folder`、
   Docusaurus 单索引目录，三者都会让「目录」看起来像文章的家。

---

## 3. 目标模型

### 3.1 SiteProfile v2

```rust
pub struct SiteProfile {
    pub id: &'static str,           // hugo / hexo / vitepress / ...
    pub name: &'static str,
    pub marker: String,
    pub roots: Vec<ContentRoot>,    // 每个根带 kind: Blog | Docs | Pages
    pub front_matter: FrontMatterFormat, // Yaml | Toml | Json | None
    pub configs: Vec<ConfigFile>,   // 站点配置、主题配置、数据文件
    pub sections: SectionRules,     // 描述符命名与字段映射
    pub taxonomies: Vec<Taxonomy>,  // name / hierarchical / source
    pub template: Option<String>,   // archetype / scaffold 的相对路径
    pub fields: Vec<FieldSpec>,     // 推导结果，前端不再手写
}

pub struct ContentRoot { pub path: String, pub kind: RootKind }
pub enum RootKind { Blog, Docs, Pages, Mixed }

pub struct ConfigFile {
    pub path: String,
    pub format: Format,             // Yaml | Toml | Json | Ts | Js
    pub role: ConfigRole,           // Site | Theme | Data | I18n | Sidebar
    pub parse: ParseMode,           // Strict | Heuristic | ReadOnly
    pub writable: bool,
}

pub enum ParseMode {
    Strict,      // YAML/TOML/JSON：可解析、可行级补丁
    Heuristic,   // JS/TS：只提取字面量，只读
    ReadOnly,    // 结构复杂或无法解析：只给路径与「打开」
}
```

`RootKind` 是新增的关键：Docusaurus 的 `blog` 与 `docs` 字段不同，VitePress 的 `docs` 与
`src/pages` 语义不同。现有 `content_roots: Vec<String>` 丢掉了这个信息。

### 3.2 解析策略三档

| 档位        | 适用                             | 读                                      | 写                                         | 失败表现                         |
| ----------- | -------------------------------- | --------------------------------------- | ------------------------------------------ | -------------------------------- |
| `Strict`    | `.yaml` `.yml` `.toml` `.json`   | `serde_yaml_ng` / `toml` / `serde_json` | `toml_edit`（TOML）/ 行级补丁（YAML/JSON） | 标红并回退到「打开原文」         |
| `Heuristic` | `.ts` `.js` `.mjs`               | 轻量词法扫描，只认字面量与一层对象      | 不写                                       | 标注「含动态表达式，未完全解析」 |
| `ReadOnly`  | 复杂结构、`i18n/`、`sidebars.js` | 只记录存在与大小                        | 不写                                       | 只显示路径                       |

**为什么 YAML 不用序列化写回**：没有任何成熟 Rust 库能保留注释与键序（`serde_yaml` 已停维护）。
沿用 `doc/frontmatter.ts` 的做法：定位键所在行，只替换值，其余字节不动。代价是只支持
「标量、行内数组、块数组」三类值的修改；`cascade`、`menus`、`permalinks` 这类嵌套结构只读。
TOML 用 `toml_edit`，它本来就是格式保留的。

### 3.3 SectionDescriptor（目录标题）

```rust
pub struct SectionDescriptor {
    pub dir: String,            // 相对仓库根，`/` 分隔
    pub title: String,          // 目录标题
    pub order: Option<f64>,     // weight / position / sidebar 序号
    pub collapsed: Option<bool>,
    pub source: String,         // 哪个文件给出的（`content/posts/_index.md`）
    pub kind: DescriptorKind,   // SectionPage | Category | IndexPage | None
    pub has_page: bool,         // 这个目录自身有没有可打开的索引页
    pub is_bundle: bool,        // 是资源包（leaf bundle / post asset），不是分节
}
```

各框架的映射：

| 框架       | 标题来源                                   | 顺序              | 折叠        | 目录级默认值     | 资源包判定                      |
| ---------- | ------------------------------------------ | ----------------- | ----------- | ---------------- | ------------------------------- |
| Hugo       | `_index.md` 的 `title` / `linkTitle`       | `weight`          | —           | `cascade`        | `index.md` 存在且无 `_index.md` |
| Hexo       | `index.md` 的 `title`                      | —                 | —           | —                | 同目录有同名 `.md`（资源目录）  |
| VitePress  | `index.md` 的 `title`，否则 sidebar `text` | sidebar 数组序    | `collapsed` | front-matter     | —                               |
| VuePress   | `index.md` / `README.md` 的 `title`        | sidebar 数组序    | —           | front-matter     | —                               |
| Docusaurus | `_category_.yml` 的 `label`，否则 `title`  | `position` / 前缀 | `collapsed` | `_category_.yml` | 单索引目录退化为链接            |
| Astro      | `index.md` 的 `title`，否则目录名          | 文件名前缀        | —           | schema 默认      | —                               |

`is_bundle` 是必须的：Hugo 的 `content/posts/hello/index.md` 与 `content/posts/_index.md`
在同一层目录里，前者是文章，后者是分节。现在两者都被 `list_articles` 收进列表，且都被
`classify` 打成 `page` 或 `post`，语义是错的。

### 3.4 字段表由画像推导

优先级：**schema（Astro）> 模板（Hugo archetype / Hexo scaffold）> taxonomies（Hugo）

> 内置画像 > 通用兜底**。

- Astro：从 `content.config.ts` 提取 `z.object({...})` 的键与类型，
  `z.string()` → `text`、`z.coerce.date()` → `date`、`z.array()` → `list`、
  `z.boolean()` → `flag`、`z.number()` → `number`。
- Hugo：`taxonomies` 声明的键按 `list` 处理；`archetypes/default.md` 里出现的键按出现顺序前置。
- Hexo：`categories` 标为层级（新控件 `tree`），`tags` 为 `list`。
- 其余：内置画像 + 文档里已存在但不在表里的键（现状保留）。

### 3.5 模板

| 框架       | 模板文件               | 变量                                         | 新建时的行为                                                                         |
| ---------- | ---------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------ |
| Hugo       | `archetypes/<type>.md` | `{{ .Date }}`、`{{ .File.ContentBaseName }}` | 取 `archetypes/default.md`，替换变量                                                 |
| Hexo       | `scaffolds/post.md`    | `{{ title }}`、`{{ date }}`、`{{ layout }}`  | 取 `post.md` 或 `draft.md`（按草稿开关）                                             |
| VitePress  | —                      | —                                            | `title` / `date` / `outline` / `sidebar`                                             |
| VuePress   | —                      | —                                            | `title` / `date` / `tags` / `categories`                                             |
| Docusaurus | —                      | —                                            | `title` / `date` / `authors` / `tags` / `draft`（blog）或 `sidebar_position`（docs） |
| Astro      | —                      | —                                            | 按 schema 生成全部必填字段                                                           |

现有 `new_article.rs` 的硬编码模板要整体删掉，改为「读模板 → 变量替换 → 缺失字段补默认值」。

---

## 4. 界面方案

### 4.1 站点面板：从四行到五页签

> **已被 RFC-0012 接替。** 侧栏宽度放不下 20 个键，配置与数据的编辑迁到
> 「站点控制台」虚拟标签页；侧栏只留概览、检查摘要与「打开控制台」。
> 本节保留作历史记录，字典、行级补丁、写前备份、数据表读写仍按本节实现。

| 页签 | 内容                                                                 | 数据来源            |
| ---- | -------------------------------------------------------------------- | ------------------- |
| 概览 | 框架、内容根（带 blog/docs 标签）、marker、front-matter 格式、主题名 | `SiteProfile`       |
| 结构 | 目录树：描述符标题 + 篇数 + 顺序；点标题打开描述符文件               | `SectionDescriptor` |
| 配置 | 站点配置表单（按 `ConfigFile` 分组）；JS 配置只读并给「打开」        | `ConfigFile`        |
| 数据 | `tags.yml` / `authors.yml` / `data/*.yaml` 的表单化编辑              | `ConfigFile` + 解析 |
| 检查 | 站点级问题清单（见 §7）                                              | `check_site`        |

面板本身仍是只读诊断优先：所有写操作都在「配置」「数据」两个页签里，且每次写入前显示
「改哪一行、改成什么」的 diff。

### 4.2 文章库：加一个「按目录」视图

现有四组（草稿 / 已发布 / 页面 / 仓库文件）保留为「按状态」；新增「按目录」：

- 每个目录一行，标题取 `SectionDescriptor.title`，右侧 `N 篇`，缩进表示层级。
- 顺序按 `order`（weight / position / sidebar 序），缺失则按名称。
- 有描述符的目录行右侧显示一个小角标（`_index` / `_category_` / `index`），点击直接打开该文件。
- 描述符文件本身**不再作为文章出现**在文章列表里（现在 `_index.md` 会混进「页面」组）。
- 资源包目录（`is_bundle`）不画分组，其文章按普通条目显示。
- 折叠状态按路径存进 `blogConfig`（localStorage 已有此机制）。

这一条直接对应用户诉求里的「在文件区做一些特殊目录标题」。

### 4.3 配置编辑器

三栏：文件列表（按角色分组：站点 / 主题 / 数据 / 翻译）→ 表单（分组卡片）→ 原文预览。

- 表单控件复用 `src/ui/props/*` 与 `settings/controls.tsx`，新增 `tree`（层级分类）与
  `keyvalue`（菜单项、社交链接）两种。
- 每一行都带 §5 的引导内容：中文标签、一句话说明、示例值、风险提示；没有字典条目的键
  显示原键名并标「未收录」。
- 原文预览只读，显示「本次会改的那一行」高亮。
- 高风险键（`baseURL` / `url` / `permalink` / `deploy` / `root`）改动前弹出确认，
  说明影响面（全站链接、部署目标）。
- 保存走新命令 `site_patch_config(path, key_path, value)`，返回 `PatchResult`：
  `Applied { line }` / `Refused { reason }`。`Refused` 时前端提示「该结构不支持表单编辑，
  请在编辑器中修改」。

### 4.4 属性面板

字段来自 §3.4 的推导结果，控件按 `FieldKind` 选。额外两条：

- Hexo 的 `categories` 用层级控件，写入 `- [A, B]` 形式（Hexo 用嵌套数组表达多层级）。
- Docusaurus 的 `authors` / `tags` 做引用补全：候选项来自 `blog/authors.yml` 与
  `blog/tags.yml` 的键；输入了不存在的键时在检查里报「引用未定义」。

### 4.5 新建文章

弹层而不是一行输入框：标题 + 目录（下拉，取 `ContentRoot` 下的分节）+ 草稿开关 +
「按模板预填」。创建后立即打开，字段顺序与模板一致。

---

## 5. 配置引导与翻译覆盖

「把 YAML 解析成表单」只解决了输入，没解决**看懂**。一个新手打开 `_config.next.yml`
看到 `scheme: Muse`、`canvas_ribbon: true`、`toc: { number: false, wrap: false }`，
表单再漂亮也不知道该改哪个。这一节定义「引导」的三层内容与翻译的组织方式。

### 5.1 三层引导

| 层  | 内容                                 | 落点                                  |
| --- | ------------------------------------ | ------------------------------------- |
| 1   | 键的中文标签（全覆盖，不留英文裸键） | 表单行标题                            |
| 2   | 一句话说明「它决定什么」+ 一个示例值 | 行尾 `?` 弹出层；空值时作 placeholder |
| 3   | 风险与常见坑（改错会怎样、依赖关系） | 同一弹出层底部，危险键额外在行内标色  |

第 3 层是最有价值的：`baseURL` 改错会导致全站链接失效，`permalink` 改错会让已有链接 404，
Hexo 的 `post_asset_folder` 只在新建文章时生效——这些都不是「看键名能猜出来」的。

### 5.2 配置字典条目

```rust
pub struct ConfigField {
    pub key: String,            // `params.homeInfoParams.Title`（点分路径）
    pub label: MessageKey,      // 术语表键，见 5.3
    pub summary: Option<MessageKey>,
    pub kind: ConfigKind,       // Text | LongText | Flag | Number | List | KeyValue | Tree | Enum
    pub default: Option<String>,
    pub example: Option<String>,
    pub options: Vec<String>,   // Enum 候选
    pub risk: Risk,             // Safe | AffectsUrls | AffectsDeploy | BreaksBuild
    pub doc: Option<String>,    // 官方文档锚点
    pub since: Option<String>,  // 版本门槛，如 Docusaurus 3.1 才有 tags.yml
}
```

字典放在 `talc-site/src/dict/<framework>.rs`，编译期常量（零新依赖、零运行时解析）。
`ConfigKind` 与现有 `FieldKind` 合并成一套，属性面板与配置表单共用控件。

### 5.3 术语表优先，框架覆盖其次

六个框架的配置键高度重叠（`title`、`date`、`tags`、`description`、`author`、`cover`、
`permalink`、`theme`、`sidebar`…）。逐框架翻译会得到 6×N 条重复文案，改一次要改六处。

- **术语表** `config.term.*`：约 120 条，覆盖所有跨框架同义的键。`title` → 「标题」、
  `baseURL` → 「站点地址」、`permalink` → 「链接格式」、`params` → 「主题参数」。
- **框架覆盖** `config.<id>.*`：只在同键不同义时使用。例：`sidebar` 在 VitePress 是
  「侧栏分组」，在 Hugo 主题里是「侧栏开关」；`layout` 在 Hexo 是「模板」，在 VitePress 是
  「页面布局」。
- **兜底**：字典里没有、但文件里存在的键，显示原键名 + 「未收录，将按文本编辑」，
  不阻塞用户。

> **实施后修正（2026-12）：** 术语表已取消。同一键名在不同框架里的语义差异比预想的多
> （Hugo `baseURL` 带结尾斜杠、Hexo `url` 不带；VitePress `base` 是部署路径、Astro
> `base` 是子路径），共用文案会误导其中一方。现在每个框架拥有自己的 `config.<id>.*`
> 标签与说明，以各自官方文档为准；自定义站点不猜语义、不显示解释，按原键名出卡片。

覆盖率是验收指标：所有 `Strict` 可写键必须有 `label`；`summary` 覆盖率 ≥ 90%；
`risk != Safe` 的键必须同时有 `summary` 与 `doc`。

### 5.4 新手引导

1. **预设对比。** 每个框架带 1–2 份「主流主题推荐配置」（Hugo PaperMod、Hexo NexT、
   VitePress 默认主题、Docusaurus classic），首次进入「配置」页签时提示
   「你的配置与推荐配置有 7 处不同」，可逐条查看并采纳。
2. **空配置解释。** 主题配置文件不存在时（如 Hexo 尚未外置 `_config.next.yml`），
   不显示空白页，而是解释「这个主题的配置现在在 `themes/next/_config.yml`，
   建议外置到站点根，升级主题时不会丢」，并给一键外置。
3. **错误就地解释。** 保存时若值非法（`permalink` 模板缺 `:title`、日期格式不合法、
   `theme` 指向不存在的目录），行内给出「期望格式 + 一个正确例子」，而不是抛错误码。
4. **首次打开的三张卡片。** 站点名 / 站点地址 / 主题，其余折叠——避免一上来就是
   80 个键的墙。

### 5.5 不翻译的部分

键名、路径、URL 模板、`date` 格式串、正则一律原样保留，用等宽字体显示。
翻译的是**标签与解释**，不是值本身；把 `:year/:month/:title` 译成中文只会让人更困惑。

---

## 6. 写回策略

1. **行级补丁，永不重序列化。** 与 `doc/frontmatter.ts` 的 `patchField` 同一思路。
2. **写前备份。** 目标文件先复制到 `<root>/.talc/backup/<时间戳>/<原相对路径>`，
   与笔记的快照机制同构（但不进 `snapshots`，那是笔记的）。
3. **工作区脏时提示。** 若 `talc-git` 报告该文件有未提交修改，保存前提示「建议先提交」。
4. **失败即退化。** 任何解析失败都返回 `Refused`，UI 引导用户去编辑器改，不尝试「尽力修复」。
5. **不碰构建产物。** `public/`、`dist/`、`_site/`、`.vitepress/dist/` 一律只读。

---

## 7. 站点级检查（扩展 `check.rs`）

| 检查项                                    | 框架                 | 严重度 |
| ----------------------------------------- | -------------------- | ------ |
| 目录描述符重复（`_index` + `index` 同层） | Hugo                 | 高     |
| sidebar `link` 指向不存在的文件           | VitePress / VuePress | 高     |
| front-matter 键不在 schema 里             | Astro                | 高     |
| `authors` / `tags` 引用未定义             | Docusaurus           | 中     |
| 分类键未在 `taxonomies` 声明              | Hugo                 | 中     |
| 草稿被 sidebar / menu 引用                | Hugo / VitePress     | 中     |
| 资源包缺同名 `.md`（Hexo）                | Hexo                 | 中     |
| 目录缺索引页（可生成）                    | 全部                 | 低     |
| 数字前缀与 `position` 冲突                | Docusaurus           | 低     |

命令：`site_check(root)` → `Vec<SiteIssue>`，与现有 `Issue` 同构（`level / path / line / code / detail`）。

---

## 8. 分期

| 阶段 | 内容                                                                 | 产出                               | 人日 |
| ---- | -------------------------------------------------------------------- | ---------------------------------- | ---- |
| M0   | `SiteProfile` v2 + 描述符解析 + 字段推导（只读）                     | 站点面板「概览 / 结构」两页签      | 3–4  |
| M1   | 文章库「按目录」视图 + 描述符角标 + 折叠持久化                       | `src/ui/blog/SectionList.tsx`      | 3–4  |
| M2   | 配置字典（术语表 + 框架覆盖）+ 引导弹出层，先只读展示                | 「配置」页签只读形态               | 3–4  |
| M3   | Hugo / Hexo 站点配置表单（`toml_edit` + YAML 行级补丁）              | 配置页签可写 + `site_patch_config` | 5–6  |
| M4   | 数据文件：`tags.yml` / `authors.yml` / `data/*.yaml` / `_data/*.yml` | 「数据」页签                       | 2–3  |
| M5   | 模板：archetype / scaffold → 新建文章弹层                            | `new_article` 重写                 | 2–3  |
| M6   | 站点检查 + JS 配置只读提取 + 预设对比                                | 「检查」页签 + `site_check`        | 3–4  |

M0–M2 不写盘，风险最低，建议先合。字典（M2）排在写盘（M3）之前，是为了让表单一出现
就带着解释，而不是先上一个「裸表单」再补文案。

---

## 9. 风险与取舍

1. **4/6 的框架不能结构化写配置。** 这是事实，不是实现缺陷。UI 必须明说「只读」，
   否则用户改了表单却没生效，比没有表单更糟。
2. **YAML 行级补丁有边界。** 嵌套结构（`cascade`、`menus`、`permalinks`、`params` 子树）
   只能整块只读。要么接受，要么引入完整 YAML AST 编辑（工作量翻倍，收益有限）。
3. **目录语义会误判。** 资源包、单索引目录、`_index` 与 `index` 同层，都可能判断错。
   兜底是「按状态 / 按目录」可切换，用户能绕开。
4. **monorepo 多站点。** 现有 `detect` 只取第一个命中。方案里 `SiteProfile` 允许
   `blogConfig` 覆盖内容根（已有 `articleDir` 机制），但不做多站点并存。
5. **性能。** 配置解析只在「打开仓库 / 显式刷新」时做，不进每键路径；描述符随文章扫描的
   同一次目录遍历收集，不额外遍历。依据 ADR-0008。
6. **写坏仓库。** 备份 + 脏工作区提示 + 拒绝写入，三道闸。不提供「批量修改」入口。

---

## 10. 验收

- 六个最小 fixture 仓库（`src-tauri/crates/talc-site/tests/fixtures/`），每个只放必要文件；
  单测覆盖：识别、内容根 kind、描述符标题与顺序、字段推导、模板变量替换。
- `SiteProfile` 走 `ts-rs` 导出，前端只 `export type`，不手写 interface。
- 行数棘轮：`profile/` 按框架拆文件，单文件 ≤ 400 行。
- i18n：新增键全部进 `zh-CN.json` / `en-US.json`，`errors.*` 走 `codes`。
- 配置字典覆盖率：所有 `Strict` 可写键必须有 `label`，`summary` ≥ 90%，
  `risk != Safe` 的键必须同时有 `summary` 与 `doc`。
- `pnpm check` 与 `cargo clippy --workspace --all-targets -D warnings` 通过。

---

## 附录 A：现有字段表的错配（`src/doc/fields.ts`）

| 框架       | 现有条目                              | 问题                                                                                           |
| ---------- | ------------------------------------- | ---------------------------------------------------------------------------------------------- |
| VitePress  | `categories`、`tags`、`date`、`order` | 都不是内置字段；`order` 是 VuePress 的概念。缺 `lastUpdated`、`prev` / `next`                  |
| Docusaurus | `date`、`categories`                  | `docs/` 里 `date` 无意义；`categories` 不存在（用 `tags`）。缺 `pagination_*`、`sidebar_*`     |
| Astro      | `pubDate` 与 `date` 并列              | 应以 schema 为准，二者只应存在一个                                                             |
| Hexo       | `top`、`excerpt`                      | `top` 是 NexT 主题字段；缺 `published`、`sticky`、`mathjax`、`disableNunjucks`                 |
| Hugo       | 缺 `publishDate`、`expiryDate`        | 也缺 `linkTitle`、`menu`、`cascade`、`build`、`outputs`、`headless`                            |
| VuePress   | 缺首页字段                            | 缺 `home`、`heroImage`、`heroText`、`tagline`、`actions`、`features`、`footer`、`sidebarDepth` |

这些错配是「手抄字段表」的必然结果，也是把字段表改为推导（§3.4）的直接理由。

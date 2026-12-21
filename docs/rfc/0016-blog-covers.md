# RFC-0016 · 博客封面：扫描组、打分与封面工作台

- 状态：已实施（P0–P2 与检查 / 固定落地；图床缓存与转存待做）
- 日期：2026-12-21
- 影响面：`talc-site`（新增 `covers/` 与 `audit/covers.rs`）、`talc-core`（错误码）、
  `src-tauri/src/commands/covers.rs`、`src/ipc/covers.ts`、`src/app/covers.ts`、
  `src/ui/blog/covers/*`、`src/app/modes/*`、`src/ui/editor/EditorSurface.tsx`、i18n
- 关联：RFC-0011（站点画像）、RFC-0012（站点控制台，虚拟标签）、ADR-0018（图片落点）

---

## 0. 结论摘要

1. **封面管理是一条管线，不是一个图片选择器**：扫描组定规则 → 解析显式 / 随文封面 →
   内容打分决定优先展示哪个仓库封面文件夹 → 封面工作台完成查看、替换、调整。
2. **封面真相只存 frontmatter。** 站点构建只认它；`.talc/covers.json` 只存扫描组规则与
   文章级固定（pins）；UI 偏好不落盘到仓库。
3. **写入只走行级补丁。** 改一行、保留注释与引号风格、写前备份到 `.talc/backup/<时间戳>/`，
   嵌套块与点分字段拒绝并引导到编辑器，任何一步失败都返回原因码。
4. **界面是一个全页虚拟标签 + 一个全局复用的选择器。** 工作台有「按文章 / 按封面」两个视图，
   侧栏面板、文章库、检查面板都能定位进来；轻操作（换封面）走弹层，浏览与批量走工作台。
5. **打分是启发式且可解释的。** 权重是常量，每一项产出结构化理由，用户固定永远压过分数。

---

## 1. 概念模型

| 概念               | 定义                                                                             | 存放位置            |
| ------------------ | -------------------------------------------------------------------------------- | ------------------- |
| 扫描组 `ScanGroup` | 内容目录 + 框架 + 封面字段 + 额外封面文件夹 + 默认文件夹 + 图床策略              | `.talc/covers.json` |
| 仓库封面           | 静态资源目录下的封面文件夹池（含 `covers/` 等子目录），或资源包里的随文封面      | 磁盘                |
| 图床封面           | frontmatter 中的 `http(s)://` 或 `//` URL                                        | frontmatter         |
| 显式封面           | frontmatter 命中封面字段的值                                                     | frontmatter         |
| 约定封面           | 资源包（`index.md` 所在目录 / Hexo 同名资源目录）里的 `cover.*`、`featured.*` 等 | 磁盘，不写回        |
| 固定（pin）        | 文章 → 封面文件夹的显式指定，优先于打分                                          | `.talc/covers.json` |

## 2. 扫描组与规则

- 没有规则文件时按 `SiteProfile` 推导默认组：取 `kind = Blog` 的内容根，没有则退到
  `Mixed`、全部根，最后退回仓库根 `.`。
- 组字段：`dirs[]`、`exclude[]`、`framework`（留空跟随画像）、`cover_fields[]`（留空用框架默认表）、
  `cover_folders[]`、`default_folder`、`folder_keywords{}`、`remote_policy: allow | warn | forbid`。
- 封面文件夹 = `asset_dirs` 中真实存在的静态目录 + 每个静态目录下的 `covers/ cover/ banners/
thumbnails/`（不存在也列出，作为上传落点）+ 惯例目录下已存在的主题子目录（如 `covers/travel`）
  - 组配置的额外目录。
- 保存前校验：路径必须是仓库内相对路径，`..`、绝对路径、盘符一律拒绝；组 id 缺失自动补全、
  重复自动加序号。

## 3. 封面解析

- 优先级：显式（frontmatter 按封面字段顺序取第一个非空）> 随文约定 > 无。建议不参与
  「当前封面」判定。
- 字段表：Hugo `cover`、`cover.image`、`images`、`image`、`featuredImage`、`thumbnail`；
  Hexo `cover`、`top_img`、`thumbnail`、`image`；VitePress `cover`、`image`、`heroImage`；
  VuePress `cover`、`heroImage`、`image`；Docusaurus `image`、`cover`；Astro `heroImage`、
  `cover`、`image`；自定义站点走通用候选表。
- 路径：`/x` 按 `asset_dirs` 的 URL 前缀映射回仓库路径；`./x`、`../x` 相对文章目录；`http(s)://`、
  `//` 是图床；`data:` 不支持。
- 尺寸只读文件头（PNG / JPEG / WebP / GIF），不解码整图；认不出返回未知。
- 状态：`none / repo / repo_missing / remote`；图床封面的 `verified` 恒为 `false`（探测待做）。
- 页面策略：被文章分类器标成 `page` 的文章（about / links 等）默认不进封面工作台，`meta`（README 等
  仓库说明）永不纳入。按 2026-12 各框架文档与主题约定：
  - 默认纳入：Hugo（PaperMod 等主题的 `cover` 对普通页面同样生效）、Hexo（NexT / Butterfly 的
    Page Front-matter 支持 `top_img`）、Docusaurus（docs 页面的 `image` 社交卡片图）；
  - 默认不纳入：VitePress / VuePress（仅首页 hero 图，普通页面没有封面字段）、Astro（页面是否可带
    封面取决于主题 schema）、自定义站点；
  - 任何分组都可用 `include_pages: true | false` 覆盖默认；自定义站点在工作台顶栏提供「显示页面」开关，
    写入所有 `framework = custom` 的分组。

## 4. 内容打分

- 文章签名：标签 + 分类（小写去重）、标题 / slug 词元、标题 + slug + 摘要 + 正文前 2000 字
  （剥掉围栏代码块）的小写文本、目录路径各段。
- 文件夹画像：目录名分词（跳过 `covers`、`images` 等通用段）+ `folder_keywords` + 使用亲和
  （已把封面绑定到该文件夹的文章标签）。
- 得分 = 标签/分类 40 + 关键词 25 + 目录亲和 15 + 同类使用 20，按理由分项取整后求和；
  无信号 0 分。理由以 `{ kind, terms, points }` 返回，文案由前端 `covers.reason.<kind>` 翻译。
- 推荐顺序：固定（pin，100 分）> 最高分 > 组 `default_folder` > 第一个有图的文件夹 > 第一个文件夹。
- 推荐文件夹内候选排序：未使用 40 / 本篇在用 20 / 他篇在用 0，加文件名与标题词元贴合 30、
  宽高比接近 16:9 15，取前 3。

## 5. 界面

- **入口**：侧栏工具「封面」打开工作台；文章库工具栏「查看封面」定位当前文章；属性面板里封面字段
  所在行尾有跳转按钮，直接打开工作台并定位该篇；检查面板问题直接打开工作台。每次从外部定位都会把
  筛选归位到默认值，避免上一次的「只看失效 / 只看无封面」残留导致列表空白。
- **封面工作台**（`VirtualKind = "covers"`，一个仓库一个标签；定位参数走 `app/covers`）：
  - 顶栏：视图切换、扫描组 / 状态筛选、搜索、上传封面、重新扫描。
  - 按文章：文章封面网格 + 右侧检查器（当前封面、来源与字段、推荐文件夹、候选封面、
    选封面 / 移除 / 固定文件夹 / 在编辑器中打开）。打分只用于排序与推荐，不把分值、命中词、
    「目录关联」这类内部启发式细节摆给用户看。
  - 按封面：左侧封面库（文件夹切换、封面卡与使用计数、图床分组）+ 右侧详情（路径 / URL /
    尺寸 / 体积、使用这篇封面的文章列表、分配给文章…）。
- **封面选择器**：左栏预览，右栏文件夹切换 + 候选网格 + 图床 URL + 本地上传；底栏选择写入
  字段、预览即将写入的那一行、应用。写入字段只列非点分键；组里只有嵌套字段时禁用并说明。
- **分配给文章**：多选文章（默认只看无封面，可搜索、全选），逐条写回并回显失败原因。
- **上传封面**：选目标文件夹，多选本地图片复制进封面文件夹，重名自动加序号。
- **封面文件管理**（按封面视图右侧详情）：本地封面提供「重命名」「调整大小」「删除封面」。
  - 删除：有文章使用时先列出受影响文章并确认；确认后把这些文章的封面字段留空（保留键、引号风格
    与行尾注释），图片先备份到 `.talc/backup` 再移出封面文件夹。任何一篇文章的字段清不掉（如嵌套
    字段）就整体回滚、不删文件。
  - 重命名：输入新文件名（省略扩展名时沿用原扩展名），文件改名后同步替换引用它的文章 frontmatter
    值里的文件名（保留目录前缀、引号风格与注释）；重名或非法文件名报错；嵌套字段同样整体回滚。
  - 调整大小：弹窗里可保存本站「标准封面大小」（写入 `.talc/covers.json` 的 `standard_size`），
    然后一键「调整为标准大小」或手输宽高「按此尺寸调整」。缩放按目标比例居中裁剪（cover 方式），
    不拉伸变形；原图备份到 `.talc/backup` 后覆盖原路径。支持 jpg / jpeg / png / webp。
  - 缩略图带索引修订号（`?v=N`），重命名 / 缩放 / 删除后绕开 WebView 缓存。
- **反馈**：写入成功给出带「撤销」的提示（6 秒）；批量写入先执行再汇总失败；文章在编辑器里
  有未保存修改时拒绝写入并说明原因。

## 6. 写回与安全

- `assign_cover`：只改顶层标量键所在行，保留冒号后的空格、引号风格与行尾注释；无 frontmatter
  时在文首创建；键不存在时追加；点分字段与后接缩进块的键返回 `nested`。
- `remove_cover`：只删字段所在行；字段不存在返回 `not_found`。
- `import_cover`：只接受图片扩展名、体积 ≤ 25 MB，目标必须是推导出的封面文件夹；重名加序号。
- `undo_cover`：只接受 `.talc/backup/` 下的备份路径，还原到原文章。
- `clear_cover`：把顶层封面字段留空（`cover: ""`，保留引号与行尾注释）。
- `delete_cover`：先对引用文章 `clear_cover`，全部成功才备份并删除图片；否则回滚。
- `rename_cover`：校验新文件名（不能为空、带路径分隔符或非图片扩展名，重名拒绝），改名并同步
  `assign_cover`；任一篇失败则还原文章并改回文件名。
- `resize_cover`：`image` crate 解码 → `resize_to_fill` 居中裁剪缩放 → 按原格式重编码（JPEG 质量 88、
  PNG、WebP 无损），原图先备份；宽高限制 16–8192。
- 写盘之后：重扫索引；文章开着就按磁盘重载编辑器，避免旧封面留在缓冲里。

## 7. 数据与模块

| 数据            | 位置                                        |
| --------------- | ------------------------------------------- |
| 文章封面        | frontmatter                                 |
| 扫描组规则、pin | `.talc/covers.json`                         |
| 写前备份        | `.talc/backup/<时间戳>/<原相对路径>`        |
| 索引缓存        | 前端内存（`coverStore`），跟着 `fsRev` 重扫 |

- Rust：`talc-site::covers`（`mod / config / collect / folders / image / import / resolve /
score / scan / write`），每个文件 ≤ 400 行；`audit/covers.rs` 复用 `scan_covers`。
- 命令：`covers_config`、`covers_set_config`、`covers_scan`、`covers_assign`、
  `covers_assign_many`、`covers_remove`、`covers_undo`、`covers_import`、`covers_delete`、
  `covers_rename`、`covers_resize`。
- 错误码：`cover.config_invalid`、`cover.name_exists`、`cover.name_invalid`、
  `cover.unsupported_image`、`cover.unwritable`。
- 检查新增：`cover_missing`（warn）、`cover_remote_forbidden`（error）、`cover_duplicate`（note）。

## 8. 待做

- 图床预览缓存与探测（超时、体积上限、SSRF 防护、`.talc/cache/covers`），以及「转存本地」。
- 按组保存 `folder_keywords`、默认文件夹与 `include_pages` 的完整设置界面（目前 `include_pages`
  在自定义站点有工作台开关，其余通过配置文件调整）。
- 嵌套封面字段（Hugo `cover: { image: ... }`）的叶子行写回；当前明确拒绝。
- 批量「采用建议」的逐文件 diff 预览（现在由「分配给文章」承担通用批量写回）。

## 9. 取舍

1. 打分不引入模型：可解释、可固定比「猜得准」重要。
2. 嵌套 frontmatter 写回是硬边界，界面必须明说而不是尽力改写。
3. 图床只处理用到的 URL，不做相册管理，不接第三方图床 API。
4. 不写自定义 frontmatter 键（焦点、裁剪框）：Astro schema 与 Docusaurus 校验会拒绝未知键。
5. 封面文件夹只列直属图片；更深层目录通过 `cover_folders` 显式登记。

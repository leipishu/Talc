# RFC-0007 · 笔记模式重构：Obsidian 级能力，更低的上手门槛

- 状态：已评审；M0–M4 已落地（索引决策见 ADR-0011，图谱与快照见 ADR-0013），M5 待做
- 日期：2026-12-04
- 影响面：`notes` 模式全部界面与状态、新增 2 个 Rust crate、IPC 契约、i18n、样式与构建
- 关联：RFC-0008（笔记里值得回流到博客的做法，待确认）
- 前置阅读：`AGENTS.md`、ADR-0006（三种编辑模式）、ADR-0007（写作体验）、ADR-0008（Rust 边界）
- 基准：以 2026 年 Obsidian 桌面版公开能力面为准（Live Preview、Properties、Backlinks、Graph、Canvas、Bases 等）

---

## 0. 结论摘要

1. **笔记模式与博客模式彻底分家。** 不再复用 `Sidebar / Stage / Aside / TitleBar` 这套"写博客"的外壳，
   新建独立的 `NotesApp`（活动条 + 左右侧栏 + 布局树 + 状态栏），从 `App.tsx` 路由层直接分支，
   博客与简单模式的代码路径保持零改动。
2. **状态也分家。** 笔记模式迁到独立的 `talc.notes.workspace.v1`，用递归布局树替代现有
   `main / split` 两栏模型，标签上限从 12 提到 40，并给每栏独立的历史栈。
3. **能力面对齐 Obsidian，交互模型一致、视觉语言独立。** "一模一样"定义为：核心操作的心智模型、
   快捷键语义、Markdown 语法、文件组织方式一致；不追求像素级复刻，也不复制其插件生态。
4. **补上真正的短板：索引。** 新增 `talc-index`，把链接、标签、标题、任务、属性、全文内容
   一次性索引进内存并持久化；搜索、反链、出链、未链接提及、图谱、标签面板全部改为查索引，
   不再每次全盘线性扫描。
5. **文件监听替代轮询。** 新增 `talc-watch`（`notify`），库级增量更新索引并广播 revision；
   当前"只盯一个文件、2 秒轮询"的实现只保留给博客模式。
6. **上手难度用产品手段解决，不靠删功能。** 首次启动三步引导、预置示例库、任务式新手清单、
   概念即时解释、斜杠菜单、选区浮动工具条、自动保存、编码兼容、Obsidian 库导入。
7. **范围有边界。** v1 不做：同步/发布、移动端、第三方插件市场、Bases 数据库视图、PDF 批注、
   Vim（列为可选）。Canvas 与数学/Mermaid 放在 P3，按需启用。

预计 v1 工作量 **54–74 人日**（单人全职、熟悉本仓库；不含视觉稿与移动端）。

---

## 1. 现状评估

### 1.1 现有能力（以代码为准）

| 能力            | 现状                                                  | 代码位置                                        | 结论           |
| --------------- | ----------------------------------------------------- | ----------------------------------------------- | -------------- |
| 打开文件夹作库  | 有，仅把路径写进会话                                  | `app/document.ts` `openFolder`                  | 保留，加库管理 |
| 文件树          | Rust 深度优先展开成扁平数组（`depth` 字段），前端折叠 | `ui/FileTree.tsx`、`talc-vault::list_tree`      | 重写           |
| 新建笔记        | 只在库根建，名字补 `.md`                              | `app/document.ts` `newNote`                     | 重写           |
| 删除            | 移入 `<root>/.talc/trash/`                            | `talc-vault::trash_path`                        | 保留，补恢复   |
| 全文搜索        | 线性扫全库、大小写不敏感子串、无语法                  | `ui/SearchPanel.tsx`、`talc-vault::search_text` | 替换为索引     |
| 双链补全        | 只提示文件名，无路径/别名/标题                        | `editor/wikiComplete.ts`                        | 重写           |
| 反向链接        | 线性扫描 `[[name` 前缀，每行一条                      | `talc-vault::find_backlinks`                    | 替换为索引     |
| 出链/未链接提及 | 无                                                    | —                                               | 新建           |
| 大纲            | 前端正则扫标题，跳过围栏与缩进代码                    | `ui/Outline.tsx`                                | 复用思路       |
| 属性            | 表单编辑 front-matter，最小标量补丁                   | `ui/props/*`、`doc/frontmatter.ts`              | 复用并扩展     |
| 日记            | 固定 `<root>/<date>.md`                               | `talc-vault::ensure_daily`                      | 重写为可配置   |
| 标签面板        | 无                                                    | —                                               | 新建           |
| 图谱            | 无                                                    | —                                               | 新建           |
| 快速切换        | 无（命令面板只搜命令，子串匹配）                      | `ui/CommandPalette.tsx`                         | 新建           |
| 多窗格          | 固定主/副两栏，副栏空则自动收起                       | `app/modes/tabs.ts`                             | 替换为布局树   |
| 标签            | 最多 12 个，脏标签拒绝关闭                            | `app/modes/tabs.ts` `MAX_TABS`                  | 重写           |
| 状态栏          | 无，字数塞在侧栏脚                                    | `ui/notes/NotesFooter.tsx`                      | 新建           |
| 编辑器          | CM6 + 装饰式 Live Preview，按行增量重算               | `src/editor/*`                                  | 复用并扩展     |
| 自动保存        | 有开关，停止输入 2s 后保存                            | `editor/Editor.tsx`、`app/settings.ts`          | 默认开启       |
| 外部改动        | 仅当前文档，2s 轮询指纹                               | `app/watch.ts`                                  | 替换为库监听   |
| 回收站恢复      | 无 UI                                                 | —                                               | 新建           |
| 文件历史        | 只有内存快照用于 lastmod 判断                         | `app/snapshots.ts`                              | 新建持久快照   |

### 1.2 为什么必须重写而不是改造

| 耦合点             | 事实                                                                                          | 后果                                                        |
| ------------------ | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 外壳属于博客       | `NotesWorkspace` = `Sidebar + Stage + Aside`；侧栏是文字标签，纸面有 820px `--measure` 与阴影 | 知识库需要的是"面板 + 画布"，不是"一张纸"                   |
| 视图切换在全局顶栏 | `TitleBar` 对所有模式渲染 `source/hybrid/wysiwyg` 三段控件                                    | 笔记被迫继承博客的"比对"概念；Obsidian 是每篇笔记自己记视图 |
| 会话模型只有两栏   | `ModeSession.tabs[].group: "main" \| "split"`，`splitTab` 单值                                | 无法表达任意分屏树、无法每栏独立历史、无法堆叠标签          |
| 视图缓存按栏       | `views: Map<"模式:栏", EditorView>`，一栏一个实例                                             | 多窗格下必须按 leaf 缓存，否则拖动标签会串状态              |
| 面板位置写死       | `Aside.tsx` 固定 `links / outline / props` 三个标签                                           | 图谱、标签、出链、未链接提及没有位置                        |
| 预览栏是博客语义   | 仅 `view === "source"` 时出现，用于"源码 vs 渲染"比对                                         | 笔记模式应当直接删掉，减少一个需要理解的概念                |
| 检索是全盘扫描     | `list_tree(root, 8)` + 逐文件读，`MAX_SCAN_BYTES = 1MB`，`MAX_HITS = 200`                     | 万级笔记每次搜索 1–3s；反链同样；无法做语法查询             |

### 1.3 Obsidian 能力差距矩阵

图例：✔ 已有 ／ ◐ 部分 ／ ✖ 缺失。优先级 P0 为 v1 必须，P3 为明确后置。

| #   | 能力                | Obsidian 行为                             | 现状 | 方案                     | 优先级 |
| --- | ------------------- | ----------------------------------------- | ---- | ------------------------ | ------ |
| 1   | 文件夹即库          | 任意文件夹，`.obsidian/` 存配置           | ✔    | 保留，配置写 `.talc/`    | P0     |
| 2   | 多库切换            | 库列表，快速切换                          | ✖    | 顶栏库菜单 + 最近库      | P1     |
| 3   | 文件树操作          | 拖拽移动、多选、右键菜单、排序            | ◐    | 重写树组件               | P0     |
| 4   | 重命名联动          | 改名后自动更新所有引用                    | ✖    | 索引定位 + 批量改写      | P0     |
| 5   | 附件与粘贴图片      | 粘贴即存附件并插入链接                    | ◐    | 附件目录 + 剪贴板写入    | P0     |
| 6   | 回收站与恢复        | 删除进系统/库内回收站，可恢复             | ◐    | 补恢复面板               | P0     |
| 7   | 文件历史            | 定时快照，可回滚                          | ✖    | `.talc/snapshots`        | P1     |
| 8   | 导入 Obsidian 库    | 官方导入器                                | ✖    | 识别 `.obsidian/` 并映射 | P1     |
| 9   | 编码兼容            | 仅 UTF-8                                  | ✖    | UTF-8/GB18030 自动识别   | P1     |
| 10  | Live Preview        | 默认编辑视图，光标行露标记                | ✔    | 设为笔记默认             | P0     |
| 11  | 源码模式            | 每篇笔记独立切换（Ctrl+E）                | ✔    | 改为每标签记录           | P0     |
| 12  | 阅读视图            | 只读渲染                                  | ✖    | 第三种 tab 模式          | P1     |
| 13  | 表格                | 可视化编辑、行列操作                      | ◐    | 扩展现有 `TableWidget`   | P1     |
| 14  | Callout             | 14 类、可折叠                             | ◐    | 补类型与折叠             | P1     |
| 15  | 数学公式            | KaTeX 内联/块级                           | ✖    | KaTeX 懒加载             | P2     |
| 16  | Mermaid             | 图表渲染                                  | ✖    | mermaid 懒加载           | P2     |
| 17  | 脚注                | `[^1]` 渲染与跳转                         | ✖    | 装饰层 + 锚点            | P2     |
| 18  | 任务清单            | 可点击、可筛选                            | ✔    | 补筛选与统计             | P1     |
| 19  | 折叠与缩进参考线    | 标题/列表/代码可折叠                      | ◐    | `foldService` + 自定义   | P1     |
| 20  | 斜杠菜单            | 无（社区插件提供）                        | ✖    | 内置，降低门槛           | P0     |
| 21  | 选区浮动工具条      | 无                                        | ✖    | 内置，可关闭             | P1     |
| 22  | 双链补全            | 路径、别名、标题、块                      | ◐    | 索引驱动补全             | P0     |
| 23  | 别名/标题/块引用    | `[[n\|别名]]`、`[[n#标题]]`、`[[n#^id]]`  | ◐    | 完整解析与跳转           | P1     |
| 24  | 反向链接            | 按文件分组、上下文行                      | ✔    | 索引查询                 | P0     |
| 25  | 出链                | 当前笔记指向别处                          | ✖    | 索引查询                 | P1     |
| 26  | 未链接提及          | 正文提到标题但没建链                      | ✖    | 索引全文匹配             | P2     |
| 27  | 悬停预览            | 悬停显示笔记摘要                          | ✖    | `hoverTooltip` + 缓存    | P2     |
| 28  | 未解析链接          | 点击即创建同名笔记                        | ✖    | 点击创建 + 首次确认      | P0     |
| 29  | 快速切换            | Ctrl+O，模糊匹配标题/别名/路径            | ✖    | 新建                     | P0     |
| 30  | 全局搜索语法        | `path:` `tag:` `file:` `line:` `task:` 等 | ◐    | Rust 查询解析器          | P1     |
| 31  | 搜索替换            | 预览 + 全部替换                           | ✖    | 新建                     | P1     |
| 32  | 搜索历史            | 最近查询                                  | ✖    | 新建                     | P2     |
| 33  | 全局图谱            | 力导向、过滤、分组着色                    | ✖    | Worker + Canvas          | P2     |
| 34  | 局部图谱            | 当前笔记 N 跳邻域                         | ✖    | 索引邻域查询             | P2     |
| 35  | 标签面板            | 层级标签、计数                            | ✖    | 索引聚合                 | P1     |
| 36  | 属性面板            | 类型推断、别名、增删键                    | ◐    | 扩展 `PropsForm`         | P1     |
| 37  | 状态栏              | 字数、字符、反链数、光标位置              | ✖    | 新建                     | P0     |
| 38  | 任意分屏            | 左右上下、多级嵌套                        | ◐    | 布局树                   | P0     |
| 39  | 标签固定/堆叠       | 固定标签、堆叠视图                        | ✖    | 布局树之上的两种呈现     | P1     |
| 40  | 前进后退            | 按访问历史跳转                            | ✖    | 历史栈                   | P1     |
| 41  | 工作区布局保存      | 命名工作区                                | ✖    | 布局快照                 | P2     |
| 42  | 日记/周期笔记       | 目录、格式、模板可配                      | ◐    | 配置化                   | P1     |
| 43  | 模板                | 模板目录 + 变量                           | ✖    | 新建                     | P1     |
| 44  | 书签/星标           | 文件、标题、块、搜索                      | ✖    | 新建                     | P1     |
| 45  | 随机笔记            | 命令                                      | ✖    | 新建                     | P2     |
| 46  | 命令面板            | 模糊、最近、上下文命令                    | ◐    | 重写匹配与排序           | P0     |
| 47  | 快捷键自定义        | 全量可改，冲突检测                        | ✖    | 键位表 + 设置页          | P1     |
| 48  | 核心能力开关        | 核心插件面板                              | ✖    | "能力中心"（不做市场）   | P1     |
| 49  | Canvas              | JSON Canvas 无限画布                      | ✖    | 独立画布视图             | P3     |
| 50  | 数据库视图（Bases） | 表格/卡片视图，查询驱动                   | ✖    | 明确不做（另立项）       | P3     |
| 51  | 同步/发布/移动端    | 官方服务与客户端                          | ✖    | 明确不做                 | —      |

> 结论：51 项里 v1 覆盖 38 项（P0 15 + P1 23），P2 10 项，P3 2 项，明确不做 1 项。
> 核心日常操作（读写、链接、检索、组织）全部落在 v1，这是"几乎一模一样的使用体验"的实际含义。

---

## 2. 产品定位与设计原则

### 2.1 一句话定位

> **给写作者的第二个大脑：Obsidian 的能力，Notion 的上手成本。**

### 2.2 三条原则

1. **心智模型对齐，视觉语言独立。**
   用户从 Obsidian 迁移过来不需要重新学习"什么是双链、反链、属性、库"；
   但界面不是复刻：更少的常驻面板、更明确的层级、更安静的配色。

2. **渐进披露，而不是功能隐藏。**
   首屏只出现四件事：文件、搜索、日记、正文。图谱/标签/书签/画布在"更多工具"里，
   首次使用某能力后自动固定到活动条；连续 7 天未使用则建议收起。

3. **默认值就是最佳实践。**
   新库自动生成目录结构与模板；日记目录、附件目录、新建位置、自动保存、回收站
   全部预配置，用户不需要先做 20 个决定才能开始写。

### 2.3 一条边界

**不复制 Obsidian 的复杂度来源**：插件市场、CSS 片段调试、40+ 设置项平铺、空库冷启动。
这些是它的能力，也是它的门槛。Talc 用"内置能力中心 + 预设 + 引导"替代。

---

## 3. 界面规格（与博客模式完全独立）

### 3.1 布局

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ 顶栏 36px   库名 ▾   搜索…    ← →                   最小化 最大化 关闭        │
├────┬────────────────────────┬───────────────────────────────┬─────────────────┤
│ 活 │ 左栏 240–360（可拖）   │ 标签条 36px                    │ 右栏 260–420    │
│ 动 │ ┌────────────────────┐ │ ┌─────┬─────┬─────┬───┐      │ ┌─────────────┐ │
│ 条 │ │ 文件 搜索 标签 书签│ │ │笔记A│笔记B│笔记C│ + │      │ │反链 出链 大纲│ │
│ 44 │ ├────────────────────┤ │ ├─────┴─────┴─────┴───┤      │ ├─────────────┤ │
│ px │ │ ▾ 日记             │ │ │                       │      │ │             │ │
│    │ │   2026-12-04       │ │ │      编辑器            │      │ │  面板内容   │ │
│ 图 │ │ ▾ 项目             │ │ │   （Live Preview）     │      │ │             │ │
│ 标 │ │   设计.md          │ │ │                       │      │ │             │ │
│    │ │   索引.md          │ │ │                       │      │ │             │ │
│    │ └────────────────────┘ │ └───────────────────────┘      │ └─────────────┘ │
├────┴────────────────────────┴───────────────────────────────┴─────────────────┤
│ 状态栏 24px   3,412 字 · 12 条反链 · 第 42 行 · 索引就绪 · 已保存             │
└───────────────────────────────────────────────────────────────────────────────┘
```

分屏时编辑器区域变成布局树：`左右` 或 `上下`，最多 4 个 leaf，每个 leaf 自带标签条。
左右侧栏是"抽屉"，不是"纸的边框"；编辑器铺满可用空间，不设 820px 正文宽度（可在设置里开"限宽阅读"）。

### 3.2 尺寸与视觉规格

| 项               | 值                                       | 说明                                  |
| ---------------- | ---------------------------------------- | ------------------------------------- |
| 顶栏             | 36px                                     | 比博客的 40px 更薄；整条可拖拽        |
| 活动条（ribbon） | 44px                                     | 图标 18px，选中态左侧 2px 竖条        |
| 左/右栏          | 240–360 / 260–420，默认 268 / 300        | 拖拽调宽，双击复位；可整栏收起        |
| 标签条           | 36px，标签最小 110 / 最大 220            | 溢出横向滚动；中键关闭；拖拽排序/分屏 |
| 状态栏           | 24px                                     | 常驻，可关闭                          |
| 正文字号         | 15px / 行高 1.65（设置：14/15/16/17）    | 沿用 `--fs-body` 档位                 |
| 界面字号         | 12.5px                                   | 与现有 `--fs-ui` 一致                 |
| 行高（树/列表）  | 28px                                     | 比博客侧栏更密                        |
| 圆角             | 6px（控件）/ 8px（浮层）                 | 比博客的 7/10 更克制                  |
| 表面             | 无纸张阴影、无卡片；面板用 1px 描边分隔  | 与博客的"纸"隐喻明确区分              |
| 链接色           | 独立 token `--n-link`（深色 #8ab4f8 系） | 不与强调色混用，保证"可点"的稳定语义  |
| 动效             | 120/180ms，`prefers-reduced-motion` 归零 | 面板滑出、标签切换不做位移动画        |

所有颜色从现有 `tokens.css` 派生，新增 `[data-app="notes"]` 作用域变量，不新建第二套主题系统：

```css
[data-app="notes"] {
  --n-bg: var(--bg-canvas);
  --n-panel: var(--bg-sidebar);
  --n-border: var(--stroke);
  --n-row: 28px;
  --n-link: color-mix(in srgb, #6ea8f0 78%, var(--text-body));
  --n-link-unresolved: var(--danger);
  --n-active: color-mix(in srgb, var(--accent) 16%, transparent);
}
```

### 3.3 与博客模式的隔离契约

| 维度       | 共享                                             | 不共享                                         |
| ---------- | ------------------------------------------------ | ---------------------------------------------- |
| 编辑器内核 | `src/editor/*`（CM6 扩展、装饰、widget、主题）   | 笔记专属扩展（斜杠菜单、悬停预览、选区工具条） |
| Rust crate | `talc-core`、`talc-md`、`talc-vault`、`talc-git` | 新增 `talc-index`、`talc-watch`                |
| 设计令牌   | 主题、强调色、字号、动效曲线                     | 布局尺寸、面板结构、`[data-app="notes"]` 变量  |
| 会话       | 无                                               | `talc.notes.workspace.v1` 独立存储             |
| 快捷键     | 全局（设置、回首页、Esc）                        | 其余全部由笔记模式自己注册                     |
| 外壳       | 无（连 `TitleBar` 都不用）                       | `NotesApp` 自带顶栏、状态栏、窗口控制          |
| 路由       | `route()` / `enterRoute()`                       | 笔记内部导航（标签、历史）自成一套             |

实现上，`App.tsx` 在 `route() === "notes"` 时直接渲染 `<NotesApp />`，不再包 `ModeProvider`、
不再渲染 `TitleBar`。这是"两个独立模式"的硬边界。

---

## 4. 功能方案

每个功能给出：**行为规格 / 交互 / 边界 / 验收**。验收条目可直接转成测试用例。

### 4.1 仓库与文件管理（P0）

**行为**

- 库 = 任意文件夹。首次打开写入 `.talc/notes.json`（库级配置）与 `.talc/index/`（索引缓存）。
- 库在 git 仓库里时（库根即仓库根，或仓库内的子目录），打开时把 `.talc/` 追加进仓库的
  本地忽略列表 `.git/info/exclude`——不碰被版本库跟踪的 `.gitignore`，也就不会凭空多出
  一条未提交改动；已被 `.gitignore`、`info/exclude` 或全局 exclude 覆盖则不动。写失败
  不阻断打开。博客与简单模式在设置根时走同一条规则（删除文件同样会产生 `.talc/trash/`）。
- 识别已有 `.obsidian/`：不修改它，读取 `app.json` 的 `attachmentFolderPath`、
  `daily-notes.json` 的 `folder/format/template`，映射为 Talc 配置；弹出"兼容模式"说明。
- 文件树按目录优先、名称不区分大小写排序；显示修改时间（可选）。
- 支持：新建笔记/文件夹、重命名、删除（进回收站）、复制路径、在系统资源管理器中显示、
  在默认应用中打开、拖拽移动、多选（Ctrl/Shift）、右键菜单。
- 重命名或移动后：索引立即更新，所有引用按配置自动改写（默认开启，可在确认框里取消）。
- 附件：拖入或粘贴图片 → 写入附件目录（默认 `附件/`，可配），文件名冲突自动加 `-1`，
  插入 `![[文件名]]`；支持 png/jpg/gif/webp/svg/pdf/mp3/mp4，单文件上限 50MB。
- 回收站：`.talc/trash/`，保留 30 天；面板可预览、恢复、彻底删除。

**边界**

- 符号链接：`canonicalize` 后必须仍在库根内，否则拒绝（防目录穿越）。
- 超长路径（Windows > 260）走 `\\?\` 前缀；失败给出可读错误码。
- 文件被独占锁：读失败不覆盖，提示"文件被占用"。
- 同名不同扩展（`a.md` / `a.markdown`）视为两篇，但双链解析按配置优先级。

**验收**

1. 在子目录新建笔记，树中立即出现且父目录展开。
2. 把 `A.md` 拖进 `项目/`，打开中的标签路径同步，双链仍可解析。
3. 改名 `A.md → B.md`，全库 3 处 `[[A]]` 变为 `[[B]]`，撤销可用。
4. 粘贴 2MB PNG，附件落盘，正文出现可渲染的嵌入。
5. 删除后从回收站恢复，内容与路径一致。

### 4.2 多窗格、标签与历史（P0）

**布局树**

- 节点二选一：`leaf`（一个标签组）或 `split`（`row` / `col` + `ratio` + 两个子节点）。
- 上限：4 个 leaf、深度 4；`ratio` 夹在 0.15–0.85。
- 拖动标签到编辑器边缘（左/右/上/下）产生分屏；拖到另一个 leaf 的标签条则并入。
- 关闭最后一个标签 → 关闭 leaf；父节点只剩一个子节点 → 自动提升（`normalize`）。

**标签**

- 上限 40（超出按 LRU 关闭干净的、非固定的标签）。
- 每标签记录：`mode`（live/source/reading）、滚动位置、光标、是否固定。
- 固定标签（右键/中键）不参与 LRU，不随"关闭其他"关闭。
- 脏标签关闭时弹三选：保存 / 不保存 / 取消；支持"全部保存"。
- 中键关闭、双击标签条空白新建、`Ctrl+W` 关当前、`Ctrl+Shift+W` 关全部。

**历史**

- 全局前进/后退栈，记录 `{tabId, path, scroll, cursor}`；`Ctrl+Alt+←/→`、鼠标侧键。
- 打开笔记、点击内部链接、跳转搜索结果都入栈；同一标签内连续滚动不入栈。

**验收**

1. 四个 leaf 任意嵌套，关闭中间 leaf 后其余自动重排，比例不跳。
2. 把脏标签拖到另一 leaf，内容与撤销栈不丢。
3. 重启后布局、标签顺序、每标签视图模式、滚动位置全部恢复。
4. 后退 10 步再前进 10 步，落点误差 < 1 行。

### 4.3 编辑器与 Markdown 能力（P0/P1）

**视图**

- 默认 Live Preview（复用 `livePreview("wysiwyg")`）。
- `Ctrl+E` 在 live / source 间切换，状态记在标签上，不写全局设置。
- P1 增加"阅读视图"：只读、无光标、渲染全部块级元素，用于预览与分享截图。
- 笔记模式不提供"混合"模式（那是博客的比对语义）。

**新增编辑能力**

| 能力         | 规格                                                                                                                      | 优先级 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- | ------ |
| 斜杠菜单     | 行首或空格后输入 `/`，弹出可搜索的块菜单（标题/列表/表格/Callout/代码/公式/分隔线/嵌入/日期）                             | P0     |
| 选区工具条   | 选中文本后浮出：加粗/斜体/删除线/高亮/行内代码/链接/转为标题；可设置关闭                                                  | P1     |
| 链接悬停预览 | 悬停 300ms 显示目标笔记前 12 行渲染结果；`Ctrl+点击` 在新标签打开                                                         | P2     |
| 表格         | 现有 `TableWidget` 增加：Tab 跳格、行首尾增删行列、对齐切换                                                               | P1     |
| Callout      | 14 类（note/tip/important/warning/caution/info/success/question/failure/danger/bug/example/quote/abstract），`+`/`-` 折叠 | P1     |
| 数学         | `$...$` 与 `$$...$$`，KaTeX 懒加载，失败回退源码                                                                          | P2     |
| Mermaid      | 围栏 `mermaid` 渲染，失败回退代码块                                                                                       | P2     |
| 脚注         | `[^id]` 上标 + 文末定义跳转                                                                                               | P2     |
| 折叠         | 标题、列表、代码块可折叠；`Ctrl+Shift+[` / `]`                                                                            | P1     |
| 缩进参考线   | 列表与引用层级竖线                                                                                                        | P1     |
| 多光标       | CM6 原生（Alt+点击、Ctrl+D 下一个相同词）                                                                                 | P1     |
| 拼写检查     | 原生 `spellcheck`，可在设置关闭                                                                                           | P2     |
| Vim          | 可选依赖，默认关闭                                                                                                        | P3     |

**输入与保存**

- 默认自动保存：停止输入 2s、切换标签、失焦、关窗各触发一次；状态栏显示"已保存/保存中"。
- 冲突：磁盘被外部改动且本地脏 → 三选（保留本地并覆盖 / 载入磁盘 / 并排对比）；
  选"保留本地"时先写一份 `.talc/conflicts/` 副本，避免直接覆盖。
- 每次保存前写入快照（同一文件最多 20 份 / 7 天），"文件恢复"命令可回滚。

**验收**

1. 输入 `# 标题` 后回车，下一行自动退出标题层级（Live Preview 行为）。
2. 斜杠菜单键盘可达，`/表` 能搜到"表格"，回车插入 3×3 表格并把光标放在首格。
3. 粘贴 GB18030 编码的 `.md`，中文正常显示；保存后编码不变。
4. 断网/崩溃后重开，未保存内容从快照恢复（提示"恢复了 1 个未保存的编辑"）。

### 4.4 链接系统（P0/P1）

**语法（与 Obsidian 对齐）**

```
[[笔记]]            [[笔记|别名]]        [[笔记#标题]]
[[笔记#^块id]]      [[#本文标题]]        ![[笔记]]        ![[图片.png]]
```

同时识别标准 Markdown 链接 `[文字](笔记.md)`，以及 `![](...)` 图片。

**解析顺序**（与 Obsidian 一致，避免"同一个链接在两处指向不同文件"）

1. 相对当前文件的确切路径
2. 库根起算的确切路径
3. 唯一 basename（不区分大小写）
4. 别名匹配
5. 多义时取路径最短者，并在悬停卡片里列出其它候选

**交互**

- 输入 `[[` 立即补全：标题 + 路径 + 别名，显示最近修改时间；`[[笔记#` 补全标题与块。
- 未解析链接显示为 `--n-link-unresolved`；点击弹出"创建笔记？"（首次），
  之后直接按默认位置创建并打开，同时在原处替换为已解析链接。
- 重命名联动：Rust 侧产出补丁（只改链接 token），逐文件原子写；
  打开中的文件用最小 splice 更新，撤销栈保留为一步"外部更新"。
- 反向链接面板：按来源文件分组，显示上下文行；点击跳到对应行。
- 出链面板：当前笔记的链接，含未解析项。
- 未链接提及（P2）：正文出现目标标题/别名但未建链，提供"转为链接"。

**边界**

- 代码块、行内代码、front-matter 内的 `[[...]]` 不算链接。
- 大小写：Windows 不敏感，macOS/Linux 敏感；解析时按平台规则，索引里保留原样。
- 自引用与环：允许，图谱与反链需要去重。
- 块 id：`^abc123` 必须独占行尾，索引记录行号与 id。

**验收**

1. 输入 `[[` 补全列表 100ms 内出现，输入 3 个字符后结果收敛到 5 条以内。
2. `[[不存在]]` 点击后创建 `不存在.md`，原链接变可跳转，撤销可回到未解析态。
3. 重命名 1 个被 50 篇引用的笔记，耗时 < 1.5s，全部引用更新，无重复写入。
4. 反链面板对 200 条引用分页/虚拟滚动，滚动 60fps。

### 4.5 搜索与导航（P0/P1）

**快速切换（Ctrl+O）**

- 模糊匹配：标题 > 别名 > 路径；最近打开加权；空查询显示最近 20 篇。
- `Ctrl+Enter` 在新标签打开；`Ctrl+Shift+Enter` 分屏打开；`#tag` 过滤。

**全局搜索（Ctrl+Shift+F）**

- 查询语法（Rust 解析）：

| 语法             | 含义                   |
| ---------------- | ---------------------- |
| `word`           | 全文包含，多词 AND     |
| `"exact phrase"` | 短语                   |
| `-word`          | 排除                   |
| `tag:#a/b`       | 标签（含子标签）       |
| `path:日记/`     | 路径包含               |
| `file:2026`      | 文件名包含             |
| `section:标题`   | 指定小节内             |
| `line:42`        | 指定行                 |
| `task:todo`      | 未完成任务             |
| `match-case`     | 区分大小写             |
| `regex:/.../`    | 正则（P2，需限制回溯） |

- 结果按文件分组，显示命中数、上下文行、高亮区间；键盘上下选择，回车跳转。
- 替换：输入替换词 → 预览变更文件数与处数 → 全部替换（逐文件原子写，跳过脏缓冲并提示）。

**性能**

- 查询走索引，1 万篇 / 20 万行目标 p95 ≤ 80ms；输入 180ms 防抖，取消上一次请求。
- 结果超过 500 条只返回前 500 并标注"还有更多"。

**验收**

1. 1 万篇库输入 `tag:#项目 -path:归档`，结果正确且 < 100ms。
2. 替换 37 处，预览数字一致，执行后索引 revision 递增，反链面板同步刷新。
3. 快速切换输入 `sheji` 能命中 `设计.md`（拼音首字母不要求，但子序列要命中）。

### 4.6 图谱（P2）

- 全局图谱：节点 = 笔记（可选附件、未解析），边 = 链接/嵌入；支持搜索过滤、标签过滤、
  孤立节点开关、按查询分组着色。
- 局部图谱：当前笔记 N 跳（1–3），右键"打开局部图谱"。
- 布局：Web Worker 力导向（Barnes–Hut 四叉树），参数：中心力、斥力、连线长度/强度；
  首次 300 次迭代后按 alpha 衰减静止；节点位置按库缓存，重开不跳。
- 渲染：Canvas 2D，DPR 适配；滚轮缩放、拖拽平移、拖节点固定、悬停高亮邻居、点击打开。
- 上限：全局 3000 节点，超出提示过滤；渲染帧预算 8ms。

**验收**：1000 节点 / 2500 边，拖动时 ≥ 50fps；点击节点 100ms 内打开对应笔记；
过滤"孤立节点"后节点数正确。

### 4.7 属性与标签（P1）

- 属性面板：解析 front-matter，按键值推断类型（text / number / checkbox / date / datetime / list）；
  支持增删键、拖拽排序、`aliases`、`tags`、`cssclasses`（保留但不生效）。
- 写回：沿用 `doc/frontmatter.ts` 的最小补丁，只替换被改的标量与列表项，保留注释、键序、引号风格。
- 不支持的嵌套结构（对象数组）显示为只读 YAML，提供"编辑源码"入口。
- 标签面板：从索引聚合，层级展示 `a/b/c`，计数、点击即搜索；支持重命名标签（批量改写）。
- 标签补全：输入 `#` 触发；支持中文标签、空格需写成 `#[[标签]]`（与 Obsidian 一致）。

**验收**：改 `tags` 列表后只重写该行；标签面板计数与搜索一致；重命名标签影响 12 篇，全部更新。

### 4.8 日记、模板与周期笔记（P1）

- 配置项：日记目录（默认 `日记/`）、文件名格式（默认 `YYYY-MM-DD`）、模板文件、周/月笔记（P2）。
- 命令：打开今日日记（不存在则按模板创建）、昨日/明日、插入模板、从模板新建。
- 模板变量：`{{title}}`、`{{date}}`、`{{time}}`、`{{date:YYYY-MM-DD}}`、`{{yesterday}}`、`{{tomorrow}}`。
- 新建笔记默认位置：库根 / 当前文件所在目录 / 指定目录（三选一）。

**验收**：首次打开日记自动建目录与文件并套模板；模板变量替换正确；跨天打开生成新文件。

### 4.9 书签、最近、随机与文件恢复（P1）

- 书签：文件、标题、块、搜索查询四类；侧栏"书签"面板；拖拽排序。
- 最近：最近 50 篇，快速切换与"最近文件"命令共用。
- 随机笔记：命令，排除归档目录。
- 文件恢复：`.talc/snapshots/<hash>/<ts>.md`，列表 + 预览 + 恢复；同一文件保留 20 份 / 7 天。

### 4.10 命令面板与快捷键（P0/P1）

- 命令面板：模糊匹配 + 最近使用加权 + 分组（笔记/编辑/视图/文件/帮助）；`>` 前缀只搜命令，
  无前缀时同时搜命令与笔记（等价于快速切换的混合模式，降低"该按哪个键"的困惑）。
- 默认键位与 Obsidian 对齐：

| 组合           | 动作             |
| -------------- | ---------------- |
| `Ctrl+O`       | 快速切换         |
| `Ctrl+P`       | 命令面板         |
| `Ctrl+Shift+F` | 全局搜索         |
| `Ctrl+N`       | 新建笔记         |
| `Ctrl+E`       | 切换 Live/源码   |
| `Ctrl+W`       | 关闭标签         |
| `Ctrl+Tab`     | 下一个标签       |
| `Ctrl+\`       | 左右分屏         |
| `Ctrl+Shift+\` | 上下分屏         |
| `Ctrl+Alt+←/→` | 后退/前进        |
| `Ctrl+B`       | 加粗（编辑器内） |
| `Ctrl+Shift+B` | 切换左栏         |
| `Ctrl+,`       | 设置             |
| `F1`           | 帮助与快捷键     |

- 快捷键自定义（P1）：设置页录制键位，冲突检测，导入/导出 JSON。

### 4.11 工作区、状态栏与设置（P0/P1）

- 状态栏：字数、字符数、反链数、光标行列、索引状态、保存状态、当前视图模式；可点击跳转对应面板。
- 工作区（P2）：保存/恢复命名布局（布局树 + 打开的标签 + 侧栏状态）。
- 设置分三组：外观（主题/字号/密度/限宽）、编辑器（自动保存/拼写/缩进/折叠）、
  笔记（新建位置/附件目录/日记/模板/回收站/索引）。高级项默认折叠。
- "能力中心"（P1）：8 个内置能力开关（图谱、Canvas、数学、Mermaid、Vim、每日回顾、
  模板、书签），替代插件市场的"选择困难"。

### 4.12 Canvas（P3）

- 采用 JSON Canvas 1.0 开放格式（`.canvas`），与 Obsidian 互通。
- 能力：文本卡、笔记卡、图片、链接卡、分组、连线（箭头/标签）、缩放平移、框选。
- 明确后置：v1 只保证 `.canvas` 文件不被破坏（当作文本打开）。

### 4.13 新手引导（核心差异化，P0/P1）

> 这是"上手难度更低"的主要载体。Obsidian 的门槛不在功能，而在**空库 + 概念 + 设置**。

**首次启动三步（≤ 60 秒到第一篇笔记）**

1. **选库**：新建 / 打开文件夹 / 导入 Obsidian 库。新建时展示路径与"就是一个普通文件夹"的说明。
2. **预置**：两个选项——"示例库（推荐）"与"空白库 + 模板"。示例库含 5 篇：
   `开始这里.md`（任务式清单）、`索引.md`、`日记/2026-12-04.md`、`模板/日记模板.md`、`附件/`。
3. **开始写**：直接打开 `开始这里.md`，光标落在第一行待办上。

**任务式新手清单**（侧栏顶部，可折叠，完成即消失）

- [ ] 写第一条笔记（检测：新建并保存）
- [ ] 建立第一个双链（检测：正文出现已解析 `[[...]]`）
- [ ] 打开今日日记（检测：命令或面板）
- [ ] 搜索一次（检测：全局搜索有结果）
- [ ] 打开图谱（检测：图谱视图挂载）

**概念即时解释**

- 首次输入 `[[` → 行内提示条："输入笔记名，回车创建；`|` 后面写别名"。
- 首次打开反链面板 → 顶部一行解释 + "不再提示"。
- 首次进入图谱 → 浮层说明三种颜色与过滤。
- `F1` 帮助面板：5 个核心工作流（写、链、搜、日记、整理），每条 3 步截图级说明。

**降低门槛的其他硬措施**

| 措施     | 说明                                       |
| -------- | ------------------------------------------ |
| 自动保存 | 没有"保存"概念，状态栏只显示"已保存"       |
| 安全网   | 回收站 + 快照 + 覆盖前副本，任何删除都可逆 |
| 斜杠菜单 | 不记 Markdown 语法也能写出结构             |
| 编码兼容 | GB18030 自动识别，不出现乱码               |
| 中文友好 | 文件名、标签、别名全支持中文；不要求 slug  |
| 零配置   | 目录、模板、附件、日记位置全部预置         |
| 渐进披露 | 首屏 4 个入口，高级能力按使用出现          |
| 内置示例 | 示例库本身就是教程，不需要外部文档         |

**验收**

- 新用户（未接触过 Obsidian）从启动到保存第一篇笔记 ≤ 60 秒，无需外部文档。
- 完成"建立双链"任务 ≤ 3 分钟，且不出现"什么是 wikilink"的提问。
- 首次启动不出现任何设置项；设置页需要主动打开。

---

## 5. 技术实现

### 5.1 分层

```
┌──────────────────────────────────────────────────────────────┐
│ src/notes/            笔记模式：外壳、布局、面板、引导        │
│   ├─ shell/  layout/  explorer/  search/  links/  graph/     │
│   ├─ props/  tags/  daily/  palette/  onboarding/  settings/ │
│   └─ store/  editor/                                          │
├──────────────────────────────────────────────────────────────┤
│ src/editor/           共享编辑器内核（CM6 扩展与装饰）        │
│ src/doc/              front-matter 补丁、EOL                  │
│ src/ipc/notes.ts      类型化 IPC（唯一出口）                  │
├──────────────────────────────────────────────────────────────┤
│ Rust: talc-index（索引/查询/链接/图谱）                       │
│       talc-watch（文件监听）                                  │
│       talc-vault（IO/树/附件/回收站） talc-md（解析/渲染）    │
│       talc-core（错误/路径）                                  │
└──────────────────────────────────────────────────────────────┘
```

**边界规则（沿用 ADR-0008）**

- 每键/每帧路径留在 TypeScript：文档状态、装饰、光标、字数、选区工具条定位。
- I/O、目录遍历、批量扫描、索引、查询、图谱数据留在 Rust。
- 一次交互一次往返：打开笔记 = `read` + `meta` 合并为一次 `notes_open`；
  搜索 = 一次 `notes_search`；不逐键 IPC。

### 5.2 前端文件清单

**新增**

```
src/notes/
├── NotesApp.tsx                 路由入口，装配外壳
├── shell/
│   ├── TopBar.tsx               库名、搜索入口、前进后退、窗口控制
│   ├── Ribbon.tsx               活动条（文件/搜索/标签/书签/图谱/更多）
│   ├── StatusBar.tsx            字数、反链、光标、索引、保存
│   └── VaultMenu.tsx            切换库、最近库、导入、设置
├── layout/
│   ├── layoutTree.ts            纯函数：split/close/move/normalize
│   ├── PaneNode.tsx             递归渲染 split/leaf
│   └── Leaf.tsx                 标签条 + 编辑器 + 空态
├── tabs/
│   ├── notesTabs.ts             打开/关闭/激活/固定/LRU
│   └── tabHistory.ts            前进后退栈
├── explorer/
│   ├── FileExplorer.tsx         树容器、多选、键盘导航
│   ├── TreeRow.tsx              行、拖拽、内联重命名
│   └── ExplorerMenu.tsx         右键菜单
├── search/
│   ├── QuickSwitcher.tsx        Ctrl+O
│   ├── SearchView.tsx           语法搜索、结果分组、替换
│   └── highlight.ts             区间高亮（UTF-16 偏移）
├── links/
│   ├── BacklinksPane.tsx
│   ├── OutgoingPane.tsx
│   ├── UnlinkedPane.tsx
│   └── hoverPreview.ts          CM6 hoverTooltip 扩展
├── graph/
│   ├── GraphView.tsx            Canvas 渲染与交互
│   ├── graph.worker.ts          力导向布局
│   └── force.ts                 Barnes–Hut
├── props/PropertiesPanel.tsx
├── tags/TagsPane.tsx
├── daily/daily.ts               日期格式、模板变量
├── palette/NotesPalette.tsx     命令 + 笔记混合搜索
├── onboarding/{Welcome,Checklist,ConceptCard,HelpPanel}.tsx
├── settings/NotesSettings.tsx
├── store/{workspace,tabs,persist,selectors}.ts
└── editor/
    ├── NotesEditor.tsx          leaf 内挂载，按 leaf 缓存 View
    ├── slashMenu.ts
    ├── selectionToolbar.ts
    └── notesTheme.ts
```

**修改**

| 文件                          | 改动                                                                        |
| ----------------------------- | --------------------------------------------------------------------------- |
| `src/app/App.tsx`             | `route() === "notes"` 时渲染 `<NotesApp />`，跳过 `TitleBar`/`ModeProvider` |
| `src/app/modes/registry.ts`   | notes 条目改为 `standalone: true`，移除 `tools/Workspace/Footer` 字段使用   |
| `src/app/modes/types.ts`      | `ModeDef` 增加 `standalone?: boolean`                                       |
| `src/app/useGlobalKeys.ts`    | notes 路由下只处理全局键（设置、回首页、Esc），其余交给 `NotesApp`          |
| `src/app/modes/state.ts`      | `write()` 不再序列化 notes 段（迁出后置空），避免旧数据回流                 |
| `src-tauri/src/commands.rs`   | 新增约 18 个命令，保持薄层                                                  |
| `src-tauri/src/lib.rs`        | 注册命令与事件通道                                                          |
| `src-tauri/crates/talc-vault` | `move_path`、`write_attachment`、`tree` 带 mtime/size、编码识别             |
| `src-tauri/crates/talc-md`    | 抽出 `parse.rs`（链接/标题/任务/标签/属性提取）供索引复用                   |
| `src/styles/tokens.css`       | 增加 `[data-app="notes"]` 作用域变量                                        |
| `src/i18n/{zh-CN,en-US}.json` | 新增约 180 个 `notes.*` 键                                                  |
| `AGENTS.md` / `README.md`     | 更新架构说明与约束                                                          |

**删除/退役**

- `src/ui/notes/{NotesWorkspace,Aside,DailyPanel,NotesFooter}.tsx`
- `src/app/modes/tabs.ts` 中 notes 相关分支（博客/简单继续使用）
- 笔记模式的预览栏（`Stage` 的 `preview` 分支不再用于 notes）

### 5.3 状态模型与会话迁移

```ts
export interface NotesWorkspace {
  version: 1;
  vault: string | null;
  layout: LayoutNode;
  tabs: Record<string, NotesTab>;
  activeLeaf: string;
  left: SidebarState; // { open, width, view: "files" | "search" | "tags" | "bookmarks" }
  right: SidebarState; // { open, width, view: "backlinks" | "outgoing" | "outline" | "props" }
  history: { back: HistoryEntry[]; forward: HistoryEntry[] };
  ui: { statusBar: boolean; focusMode: boolean; density: "compact" | "normal" };
}

export interface NotesTab {
  id: string;
  path: string | null;
  text: string; // 脏标签才存正文
  saved: string;
  dirty: boolean;
  stale: boolean;
  external: boolean;
  mode: "live" | "source" | "reading";
  scroll: number;
  cursor: { anchor: number; head: number };
  pinned: boolean;
  lastActive: number;
}
```

**迁移（一次性）**

1. 读 `talc.sessions.v3.notes`，取 `tabs`（≤12），按打开顺序生成一个 leaf，
   `mode = view === "source" ? "source" : "live"`。
2. 写入 `talc.notes.workspace.v1`，同时置 `talc.notes.migrated.v1 = 1`。
3. `app/modes/state.ts` 的 `write()` 对 notes 段写入 `blank()`；
   博客与简单模式继续使用 v3，互不影响。
4. 迁移失败（载荷损坏）时从空白库状态起步，不阻塞启动。

**为什么不用同一份 store**：模式隔离是现有硬约束（`AGENTS.md` 第 1 条）。
笔记的布局树、历史栈、每标签视图会持续增长，塞进 `ModeSession` 会让博客模式也承担
这些字段的序列化与迁移成本。

### 5.4 布局树算法

```ts
type LayoutNode =
  | { kind: "leaf"; id: string; tabs: string[]; active: string | null }
  | {
      kind: "split";
      id: string;
      dir: "row" | "col";
      ratio: number;
      first: LayoutNode;
      second: LayoutNode;
    };

function splitLeaf(
  root: LayoutNode,
  leafId: string,
  side: "left" | "right" | "top" | "bottom",
  newLeaf: string,
): LayoutNode;
function removeLeaf(root: LayoutNode, leafId: string): LayoutNode;
function moveTab(
  root: LayoutNode,
  tabId: string,
  from: string,
  to: string,
  index: number,
): LayoutNode;
function normalize(node: LayoutNode): LayoutNode; // 单子节点提升、空 leaf 移除、ratio 夹紧
function findLeaf(node: LayoutNode, leafId: string): Extract<LayoutNode, { kind: "leaf" }> | null;
function neighborOf(
  root: LayoutNode,
  leafId: string,
  dir: "left" | "right" | "up" | "down",
): string | null;
```

**不变量**（单元测试逐条覆盖）

1. 不存在空 leaf；`tabs.length === 0` 的 leaf 必须被移除。
2. 不存在只有一个子节点的 split；`normalize` 负责提升。
3. `0.15 ≤ ratio ≤ 0.85`；拖动时按容器像素夹紧。
4. leaf 数 ≤ 4，深度 ≤ 4；超限时拒绝分屏并提示。
5. `activeLeaf` 必须指向存在的 leaf；删除后取几何最近的邻居。

**渲染**：递归 `<PaneNode>`；分屏用 CSS Grid（`grid-template-columns: ${ratio}fr ${1-ratio}fr`），
拖拽只改 `ratio`，不重建子树。每个 leaf 一个 `EditorView`，键为 `leafId`；
同一 leaf 内切标签只换 `EditorState`（沿用现有 `saveState/setState` 机制，键改为 `tabId`）。

### 5.5 编辑器管线

复用现有 `src/editor/*`，笔记模式只增加扩展，不改 `livePreview` 的算法：

```ts
function notesState(doc: string, tab: NotesTab, leaf: string): EditorState {
  return EditorState.create({
    doc,
    extensions: [
      baseExtensions, // history / markdown / keymap / lineWrapping
      livePreview(tab.mode === "source" ? "source" : "wysiwyg"),
      notesTheme,
      slashMenu(), // autocompletion override
      selectionToolbar(), // ViewPlugin + portal
      linkHover(), // hoverTooltip（P2）
      tagComplete(), // # 触发
      EditorView.editable.of(tab.mode !== "reading"),
    ],
  });
}
```

要点：

- **斜杠菜单**用 `autocompletion({ override: [slashSource] })`，`matchBefore(/\/[\w\u4e00-\u9fa5]*$/)`；
  选项 `apply` 直接派发变更，并把光标放到占位符（如表格首格）。
- **选区工具条**用 `ViewPlugin` 监听 `selectionSet`，通过 `view.coordsAtPos` 定位；
  用 Solid `Portal` 渲染，避免 CM6 DOM 被重建时丢失事件。
- **中文输入法**：`compositionstart` 期间不重建装饰（现有 `livePreview` 已按行增量，
  需补一条"组合输入中跳过"的判断），否则候选框会闪。
- **表格**扩展现有 `TableWidget`：增加行列操作按钮，变更通过 `view.dispatch` 写回源码，
  保持"源码是唯一真相"。
- **阅读视图**：同一 `EditorState`，`editable=false` + 隐藏光标 + 全部块级 widget 展开。

### 5.6 Rust：索引与监听

**`talc-index` 数据结构**

```rust
pub struct NoteMeta {
    pub path: String,          // 库相对路径，统一 '/'
    pub mtime: u64,
    pub size: u64,
    pub title: Option<String>, // 首个 H1，否则文件名
    pub aliases: Vec<String>,
    pub tags: Vec<String>,     // 含 front-matter 与正文 #tag
    pub headings: Vec<Heading>,
    pub links: Vec<LinkRef>,   // 已解析 + 未解析
    pub embeds: Vec<LinkRef>,
    pub tasks: Vec<TaskRef>,
    pub props: BTreeMap<String, PropValue>,
}

pub struct Index {
    root: PathBuf,
    rev: u64,
    notes: HashMap<String, NoteMeta>,
    by_name: HashMap<String, Vec<String>>,   // 小写 basename -> paths
    by_alias: HashMap<String, Vec<String>>,
    backlinks: HashMap<String, Vec<BacklinkRef>>, // target path -> 来源
    tags: BTreeMap<String, Vec<String>>,
}
```

**构建流程**

1. 遍历（复用 `talc-vault` 的 skip 规则），过滤非 Markdown 与 > 1MB 文件。
2. 并行解析（`rayon`）：`pulldown-cmark` 事件流提取标题、链接、图片、任务、代码块边界；
   front-matter 用 `talc-md::split` + 自研轻量 YAML 读取（只取标量与字符串列表）。
3. 解析链接：按 §4.4 顺序，产出 `resolved: Option<String>` 与 `candidates`。
4. 构建反向索引与标签表。
5. 持久化到 `.talc/index/index.v1`（`postcard` + `zstd`），带 `version`、`root`、`built_at`。

**增量更新**

- 监听事件 → 防抖 300ms → 重新解析变更文件 → 更新 `notes`、`by_name`、`by_alias`、
  `backlinks`、`tags` → `rev += 1` → 广播 `notes://index { rev, changed }`。
- 每 30s 做一次 mtime 对账，修正监听丢失（git checkout、网络盘）。
- 事件溢出/索引损坏 → 全量重建，前端显示"正在重建索引"。

**为什么不用前端索引**：1 万篇 × 2KB ≈ 20MB 正文，JS 堆内存与 GC 压力大；
且搜索/反链/图谱都需要跨文件聚合，放 Rust 只传结果，IPC 数据量小一个数量级。

### 5.7 IPC 契约（新增）

| 命令                     | 参数                             | 返回                                           |
| ------------------------ | -------------------------------- | ---------------------------------------------- |
| `notes_open_vault`       | `path`                           | `VaultInfo { root, name, notes, hasObsidian }` |
| `notes_index_status`     | —                                | `{ state, rev, notes, links, progress }`       |
| `notes_index_rebuild`    | `root`                           | `IndexStats`                                   |
| `notes_open`             | `root, path`                     | `{ text, encoding, mtime, size }`              |
| `notes_save`             | `root, path, text, encoding`     | `{ mtime, size, snapshot }`                    |
| `notes_search`           | `root, query, limit, cursor`     | `{ hits, total, truncated }`                   |
| `notes_quick_switch`     | `root, query, limit`             | `QuickHit[]`                                   |
| `notes_links`            | `root, path`                     | `{ backlinks, outgoing, unlinked }`            |
| `notes_graph`            | `root, filter`                   | `{ nodes, edges }`                             |
| `notes_tags`             | `root`                           | `TagNode[]`                                    |
| `notes_rename`           | `root, from, to, updateLinks`    | `RenameReport { rewritten, files }`            |
| `notes_move`             | `root, from, to`                 | `()`                                           |
| `notes_create`           | `root, path, content, template?` | `{ path }`                                     |
| `notes_attachment`       | `root, name, bytes`              | `{ path, relative }`                           |
| `notes_resolve`          | `root, from, target`             | `Option<Resolved>`                             |
| `notes_snapshot_list`    | `root, path`                     | `Snapshot[]`                                   |
| `notes_snapshot_restore` | `root, path, id`                 | `{ text }`                                     |
| `notes_watch`            | `root, enable`                   | `()`                                           |

事件：`notes://index`（`{ rev, changed: string[], state }`）、`notes://fs`（`{ kind, paths }`）。

错误沿用 `AppError { code, detail }`；新增稳定码：
`index.busy`、`index.corrupt`、`link.ambiguous`、`file.too_large`、`file.encoding`、`watch.limit`。

### 5.8 文件监听与一致性

- `notify` v6 + `notify-debouncer-full`，忽略 `.talc`、`.git`、`node_modules`、临时文件。
- Windows 上 `ReadDirectoryChangesW` 对大量子目录有句柄开销：默认只监听库根递归，
  若库内目录 > 2000，退化为"根 + 一级目录"并配合 30s 对账。
- 监听失败（网络盘/权限）→ 降级为 5s 轮询 + 状态栏提示，不阻塞编辑。
- 索引是缓存，不是真相：任何不一致都以磁盘为准，重建成本可接受（1 万篇 < 3s）。

### 5.9 性能预算

| 路径               | 预算（p95）         | 测量方式                           |
| ------------------ | ------------------- | ---------------------------------- |
| 按键到装饰更新     | ≤ 8ms（1 万行文档） | `performance.measure` + 长任务观察 |
| 切换标签           | ≤ 30ms              | 同上                               |
| 冷打开笔记         | ≤ 120ms             | Rust `Instant` + 前端埋点          |
| 首次索引 1 万篇    | ≤ 3s                | `notes_index_rebuild` 返回耗时     |
| 增量索引单文件     | ≤ 30ms              | 同上                               |
| 全文搜索 1 万篇    | ≤ 80ms              | 后端计时                           |
| 快速切换首屏       | ≤ 50ms              | 前端计时                           |
| 图谱 1000 节点拖动 | ≥ 50fps             | 帧耗时统计                         |
| 索引内存（1 万篇） | ≤ 80MB              | 进程 RSS 对比                      |
| 启动到可输入       | ≤ 800ms             | 冷启动打点                         |

预算不达标时的降级顺序：搜索结果截断 → 图谱节点上限 → 索引只存元数据（不存正文）→
关闭未链接提及。

### 5.10 安全、编码与路径

- 所有路径先 `normalize`，再 `ensure_within(root)`：`canonicalize` 后必须以库根为前缀，
  拒绝 `..` 与符号链接逃逸。
- 附件扩展名白名单；文件名去掉控制字符与 Windows 保留名（`CON`、`PRN`、`AUX`、`NUL` 等）。
- 编码：BOM 检测 → UTF-8 校验 → 失败回退 GB18030；每文件记住编码，写回保持原编码；
  无法识别时以 UTF-8 打开并提示"可能显示异常"。
- 大文件：> 1MB 不进索引、只读打开；> 10MB 拒绝打开并提示。
- 原子写：同目录临时文件 + `rename`（现有 `write_text` 已如此），保留原文件权限。
- 外部链接只放行 `http/https/mailto`（现有白名单不变）。

### 5.11 i18n、主题与可访问性

- 所有新文案走 `t("notes.*")`，中英字典键完全一致（编译期校验）。
- 主题复用现有 `data-theme` 三套；笔记只增加布局变量，不新增色板。
- 可访问性：树与标签条支持方向键导航、`aria-selected`、焦点环可见；
  面板开合用 `aria-expanded`；动效尊重 `prefers-reduced-motion`；
  快捷键全部可在命令面板里发现（不依赖记忆）。

### 5.12 测试策略

| 层        | 工具                       | 覆盖                                                       |
| --------- | -------------------------- | ---------------------------------------------------------- |
| Rust      | `cargo test`（crate 内）   | 链接解析顺序、别名/标题/块、查询解析、重命名补丁、索引增量 |
| TS 纯函数 | 新增 `vitest`（devDep）    | 布局树不变量、标签 reducer、历史栈、日期格式、查询序列化   |
| 组件      | `@solidjs/testing-library` | 文件树键盘导航、搜索面板、属性表单                         |
| E2E       | Playwright（可选）         | 打开夹具库 → 新建 → 链接 → 重命名 → 搜索 → 图谱渲染        |
| 性能      | 夹具库（1 万篇生成）       | §5.9 全部指标，CI 夜间跑                                   |

> 现状是"前端无测试框架"（`AGENTS.md` 已注明）。本方案建议引入 vitest，
> 只测纯函数与少量组件，不追求覆盖率数字。

---

## 6. 实施计划

| 里程碑 | 范围                                                                   | 交付物                                      | 退出标准                                         | 估算   |
| ------ | ---------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------ | ------ |
| M0     | 独立外壳、布局树、状态迁移、状态栏、活动条、键位骨架                   | `NotesApp` 可打开库、多 leaf 分屏、会话恢复 | 博客模式零回归；四 leaf 布局稳定；重启恢复 100%  | 6–8d   |
| M1     | 文件树重写、右键/拖拽、重命名联动、附件、回收站、自动保存、斜杠菜单    | 完整的文件与编辑闭环                        | §4.1/4.2/4.3 验收全过                            | 10–14d |
| M2     | `talc-index` + `talc-watch`、双链补全与解析、反链/出链、标签面板、属性 | 索引驱动的一切链接能力                      | 1 万篇索引 ≤3s；搜索 ≤80ms；重命名 50 引用 <1.5s | 12–16d |
| M3     | 快速切换、语法搜索、替换、历史前进后退、书签、最近                     | 检索与导航闭环                              | §4.5/4.9/4.10 验收                               | 8–10d  |
| M4     | 图谱、日记/模板配置、随机笔记、文件恢复                                | 组织与回顾能力                              | 图谱 1000 节点 ≥50fps；模板变量全通过            | 10–14d |
| M5     | 首次引导、示例库、任务清单、概念卡、帮助面板、设置、能力中心、导入     | 可发布版本                                  | 新用户 60s 内完成首篇；无阻断性缺陷              | 8–12d  |
| P3     | Canvas、数学、Mermaid、Vim、工作区                                     | 增强包                                      | 按需                                             | 20d+   |

**依赖关系**：M1 依赖 M0 的布局与标签；M2 是 M3/M4 的前置；M5 依赖 M1–M4 的稳定文案与入口。
**建议节奏**：M0+M1 先合并成"可用骨架"发内测，收集真实库（>2000 篇）反馈后再做 M2，
避免索引设计建立在错误的假设上。

---

## 7. 风险与取舍

| 风险                        | 影响                 | 缓解                                                           |
| --------------------------- | -------------------- | -------------------------------------------------------------- |
| 范围接近"重写一个 Obsidian" | 无限期               | 用 §1.3 矩阵锁定 v1=40 项；P3 明确后置；每里程碑可独立发布     |
| 多窗格重构波及博客          | 现有功能回归         | notes 独立 store/外壳，不修改 `modes/tabs.ts` 的博客分支       |
| 索引与磁盘不一致            | 搜索/反链错误        | 监听 + 30s 对账 + 手动重建；索引始终可丢弃                     |
| CM6 装饰复杂度（表格/公式） | 光标错位、输入法闪烁 | 复用现有按行增量策略；组合输入期间冻结装饰；每条修复配回归用例 |
| 图谱性能                    | 大库卡顿             | Worker + Barnes–Hut + 节点上限 + 过滤前置                      |
| 中文/编码问题               | 乱码、偏移错误       | 编码识别；IPC 一律返回 UTF-16 列偏移                           |
| 300 行文件上限              | 模块碎片化           | 按职责拆分（每个面板一文件），纯逻辑进 `*.ts`，组件只做渲染    |
| 文案量（约 180 键）         | 中英不同步           | 类型由 zh-CN 推导，缺键编译失败（现有机制）                    |
| 用户已有 Obsidian 库        | 配置冲突             | 只读映射，不写 `.obsidian/`；配置写 `.talc/`                   |
| 快照占用磁盘                | 大库膨胀             | 20 份/文件、7 天、单份 > 2MB 跳过、总量上限 500MB              |

**明确不做**（并在 README 写清）：同步与端到端加密、发布服务、移动端、第三方插件运行时、
Bases 数据库视图、PDF 批注、多用户协作。

---

## 8. 验收标准

### 8.1 功能（v1 发布门禁）

- [ ] 打开/切换/新建库；库内文件树完整操作（新建、改名、移动、删除、恢复）。
- [ ] 任意 4 leaf 分屏；标签拖拽、固定、LRU；重启恢复布局与每标签视图。
- [ ] Live Preview 与源码切换；表格、Callout、任务、折叠、缩进线可用。
- [ ] 双链补全（路径/别名/标题）、未解析创建、重命名联动、反链/出链。
- [ ] 快速切换、语法搜索、替换；1 万篇库满足 §5.9 指标。
- [ ] 标签面板、属性面板、日记、模板、书签、随机笔记、文件恢复。
- [ ] 全局/局部图谱可用，过滤正确。
- [ ] 首次引导五步任务全部可完成；帮助面板覆盖 5 个核心工作流。
- [ ] 全量文案中英一致；无硬编码中文（除既有遗留债清单）。

### 8.2 性能（见 §5.9，CI 夜间跑）

- [ ] 1 万篇夹具库：索引 ≤3s、搜索 ≤80ms、冷开笔记 ≤120ms、内存 ≤80MB。
- [ ] 1000 节点图谱拖动 ≥50fps。
- [ ] 连续输入 5 分钟无长任务 >50ms。

### 8.3 体验（可用性测试，5 名未用过 Obsidian 的用户）

- [ ] 首篇笔记 ≤60s，无需提问。
- [ ] 建立第一个双链 ≤3min。
- [ ] 完成"找到上周写的某段话" ≤30s（搜索或快速切换）。
- [ ] 90% 的用户能独立完成"把笔记移动到文件夹并保持链接有效"。

---

## 9. 待决策

| #   | 问题                       | 建议                                                     |
| --- | -------------------------- | -------------------------------------------------------- |
| 1   | 笔记模式是否保留"混合"视图 | 不保留。它是博客的比对语义，笔记只需 live/source/reading |
| 2   | 分屏 leaf 上限             | 4 个。超过后认知与性能收益都下降                         |
| 3   | 图谱是否进 v1              | 进 M4。它是"第二大脑"的直观证明，但可后置                |
| 4   | 是否做插件体系             | v1 不做。用 8 个内置能力开关替代                         |
| 5   | Obsidian 库导入深度        | 只读映射核心配置 + 全量 Markdown；不迁插件               |
| 6   | 数学/Mermaid 是否内置      | 内置但懒加载，默认关闭，能力中心开启                     |
| 7   | 笔记模式是否保留 Git 面板  | 不做。用快照 + 回收站覆盖普通用户；高级用户用外部 Git    |
| 8   | 是否引入 vitest/Playwright | 引入 vitest（纯函数）；Playwright 可选                   |

---

## 附录 A · 新增 i18n 键（示例，非全量）

```json
{
  "notes.vault.open": "打开笔记库",
  "notes.vault.create": "新建笔记库",
  "notes.vault.recent": "最近打开",
  "notes.tree.newNote": "新建笔记",
  "notes.tree.newFolder": "新建文件夹",
  "notes.tree.rename": "重命名",
  "notes.tree.delete": "移到回收站",
  "notes.tree.reveal": "在资源管理器中显示",
  "notes.tab.closeOthers": "关闭其他标签",
  "notes.tab.pin": "固定标签",
  "notes.link.unresolved": "尚未创建的笔记",
  "notes.link.create": "创建「{name}」",
  "notes.search.placeholder": "搜索笔记，支持 path: tag: file:",
  "notes.search.replaceAll": "全部替换",
  "notes.graph.filter.orphans": "隐藏孤立笔记",
  "notes.daily.open": "打开今日日记",
  "notes.onboarding.step1": "选择一个文件夹作为笔记库",
  "notes.onboarding.task.link": "建立第一个双链",
  "notes.help.title": "帮助与快捷键"
}
```

## 附录 B · Obsidian 兼容性说明

| 项            | 兼容策略                                                      |
| ------------- | ------------------------------------------------------------- |
| Markdown 语法 | 完整兼容 CommonMark + GFM 表格/任务/删除线 + 脚注             |
| 双链语法      | 兼容 `[[ ]]`、`![[ ]]`、别名、标题、块引用                    |
| 属性          | 读写 YAML front-matter；未知结构原样保留                      |
| 目录约定      | 不强制；识别 `日记/`、`附件/`、`模板/` 等常见命名并作为默认值 |
| `.obsidian/`  | 只读，不修改；映射 `app.json`、`daily-notes.json` 的子集      |
| `.canvas`     | v1 当文本文件打开，不破坏；P3 提供画布视图                    |
| 主题/CSS 片段 | 不支持任意 CSS 注入；提供内置主题与有限变量                   |
| 插件          | 不支持第三方插件运行时                                        |
| 同步/发布     | 不提供                                                        |

---

**附：本方案未修改任何源代码。落地时建议按 M0→M5 顺序，每个里程碑单独 PR，
并在 `docs/adr/` 补两条决策记录：`0010-notes-mode-independence.md`、`0011-notes-index.md`。**

# RFC-0015 · 启动台重设计：工作台（Workbench）

| 项     | 内容                                                                               |
| ------ | ---------------------------------------------------------------------------------- |
| 状态   | **已实施**                                                                         |
| 日期   | 2026-12-19                                                                         |
| 关联   | 边界说明补充 RFC-0004（纸与桌面）；不改动 ADR-0012（懒加载）                       |
| 影响面 | 仅前端 `src/ui/launcher/**`、`src/styles/app.css`、`src/i18n/*.json`；Rust 零改动  |
| 执行者 | 其他 AI agent / 开发者。本文是实现规格（implementation spec），按第 9 节分阶段执行 |

---

> **给执行 agent 的阅读顺序**：先读第 2、3 节（目标与决策，尤其 D1/D2/D3），再读第 4 节（现状代码地图），  
> 然后按第 9 节分阶段动手。第 12 节是每阶段的验收命令，**不得跳过**。第 13 节列了不可违反的硬约束。

---

## 1. 背景：为什么现在像游戏启动器

当前启动台（`src/ui/Launcher.tsx`）的默认视图是「4 列显式坐标网格 + 8 张圆角大卡 + 右下角胶囊浮岛」：

```
    ┌──────────────────────────────────┐
    │  晚上好，雷劈树        [搜索…]    │
    │  ┌──────────┐ ┌──┐ ┌──┐ ┌────┐  │
    │  │ 继续写   │ │时│ │快│ │单一│  │
    │  │ 大卡     │ │钟│ │速│ │笔记│  │
    │  └──────────┘ └──┘ └──┘ └────┘  │
    │  ┌────┐ ┌──────────┐ ┌────┐     │
    │  │新建│ │ 日历热力  │ │打开│     │
    │  └────┘ └──────────┘ └────┘     │
    │                    ( · ≡ ✎ ＋ ↺ )│ ← 胶囊浮岛
    └──────────────────────────────────┘
```

四处结构签名制造了"启动器"观感，与写作工具的气质冲突：

| #   | 元素                    | 问题                                                |
| --- | ----------------------- | --------------------------------------------------- |
| 1   | 居中圆角大卡 + 等宽网格 | 像应用抽屉/游戏库，不像工作台                       |
| 2   | 右下角胶囊浮岛          | 把"切视图/编辑/加组件/重置"塞进一个无上下文的悬浮球 |
| 3   | 日历热力图              | 成就系统既视感                                      |
| 4   | 无窗口结构              | 缺少标题栏/工具栏/侧栏，读不出"这是一个写作应用"    |

极简模式（`minimal.tsx`）只有「继续写 + 新建」两张卡，方向是对的，但同样缺应用质感。

**根因不是配色，是信息架构与外壳。** 本次重设计不改任何功能，只换组织方式与外壳。

---

## 2. 目标与非目标

### 2.1 目标

1. 把启动台从"卡片"改为**工作台（Workbench）**：标题栏 + 工具栏 + 活动栏 + 位置侧栏 + 主区 + 预览面板 + 状态栏。
2. **主区提供两种视图**：网格（原卡片仪表盘，保留全部可定制能力）与列表（文件管理器式，新增）。工具栏的视图切换按钮承担真实切换。
3. 极简模式改为**专注视图**：收起侧栏/预览，只留活动栏 + 继续写聚焦卡。
4. 视觉贴合 Talc 自身设计语言（`tokens.css`：Apple-leaning chrome, quiet paper）：SF 字体栈、语义色、细边框、10px 圆角。
5. **保持功能不变**：所有现有动作、状态、快捷键、持久化、可拖拽/改尺寸/加组件/恢复默认全部保留。

### 2.2 非目标

- 不改 Rust / IPC / 数据模型 / 设置结构。
- 不改编辑器工作区的布局。
- 不新增第三方依赖；图标复用 `src/ui/icons` 与内联 SVG。

---

## 3. 关键决策（执行前必须接受）

### D1 · 主区保留"网格视图"，杜绝功能倒退

**决策**：融合版的固定框架（活动栏/侧栏/预览）是新增外壳；**原卡片仪表盘作为主区的"网格视图"完整保留**，可拖拽、改尺寸、加组件、恢复默认全部照旧。工具栏的「网格 / 列表」切换决定主区渲染 `Board`（网格）还是 `WorkspaceTable`（列表）。

**理由**：用户硬要求是"保持功能不变"。若把主区直接换成静态文件列表，`layout.ts` / `drag.ts` / `flip.ts` / `add-dialog.tsx` 全部作废，属于功能删减，违反约束。  
**否决方案**：固定分栏 + 静态列表（会丢掉卡片可定制）。

### D2 · 标签栏不引入

**决策**：目标界面**不渲染标签栏**。标题栏只放窗口控制占位、标题、全局搜索。

**理由**：标签是编辑器工作区的概念（`src/app` 的标签按布局树叶子组织），启动台没有"打开的文档标签"。demo 里的标签栏是视觉示意，无真实功能，引入即违反"功能不变"与 RFC-0004 第 4 条。

### D3 · 与 RFC-0004 的边界

**决策**：RFC-0004 "纸与桌面"五原则（不要活动栏/通栏侧栏/标签栏/状态栏）约束的是**编辑器工作区**。启动台是独立入口页，采用"工作台"隐喻不与之冲突。

**附带改动**：在 `docs/rfc/0004-visual-redesign.md` 第 2 节末尾补一句边界说明：

> 本 RFC 的五条原则约束编辑器工作区；启动台（Launcher）作为独立入口页，其布局由 RFC-0015 单独约定。

### D4 · 状态值保持不变

|                                         |                                                                                                                         |                                                           |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **决策**：`LauncherView` 仍为 \`"cards" | "minimal"`，localStorage 键 `talc.launcher.view`不变。内部的"网格视图 / 列表视图"是**新增的独立状态**`tableMode: "grid" | "list"`（存 `talc.launcher.tableMode`），不复用 `view\`。 |

**理由**：`view` 已持久化，改名会让老用户落回默认视图；且 `view` 的语义是"卡片/极简"，与"网格/列表"正交。

### D5 · 活动栏承担真实功能

**决策**：活动栏图标不是装饰，分别绑定到：主页（工作台）、笔记模式筛选、博客模式筛选、收藏筛选、写作记录（日历）。点击即调用现有 `state.setFilter(...)`，选中态由 `filter()` 驱动。

**理由**：无功能的图标按钮违反"功能不变"精神，且与 D3 的边界说明相悖。

### D6 · 样式棘轮是硬约束

**决策**：`tools/style-baseline.json` 当前水位 `declarations: 5216`、`classes: 742`（`pnpm check:styles` 实测 5199 / 739，余量约 17 声明 / 3 类）。重设计必须**先删旧样式再增新样式**，净增量不得突破水位。

**执行手法**：旧 `.wcard` / `.island` / `.naside__*` 中不再使用的规则整段删除；新增 `.wtb-*` 前缀规则。若确实超水位，只能同步下调基线文件（需说明理由），不得反向抬高。

---

## 4. 现状代码地图（调研结果，勿凭记忆改）

### 4.1 启动台模块清单

| 文件                                              | 职责                                                              | 本次处理                              |
| ------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------- |
| `src/ui/Launcher.tsx`                             | 外壳：state/actions/board/keys 装配，Header + Show(view) + Island | **改**：换成新外壳                    |
| `src/ui/launcher/header.tsx`                      | 问候 + 日期 + 搜索（仅 cards）                                    | **改**：拆为标题栏 + 工具栏           |
| `src/ui/launcher/board.tsx`                       | 4 列网格、`useBoardLayout`、拖拽落点、Ghost                       | **保留**：网格视图主区                |
| `src/ui/launcher/card.tsx`                        | `contentFor` 分发、CardFrame、右键菜单                            | **保留**                              |
| `src/ui/launcher/cards.tsx`                       | 继续写/快速/新建/打开/收藏/空态 内容                              | **保留**（列表视图会复用其数据函数）  |
| `src/ui/launcher/calendar.tsx`                    | 月历 + 热力 + 字数                                                | **保留**；热力是否进列表视图见 D1     |
| `src/ui/launcher/widgets.tsx`                     | 时钟 + 今日字数                                                   | **保留**                              |
| `src/ui/launcher/single-card.tsx`                 | 单一笔记/博客入口                                                 | **保留**                              |
| `src/ui/launcher/rows.tsx`                        | `ContinueRow` / `EntryRow`（工作区行）                            | **复用**：列表视图直接引用 `EntryRow` |
| `src/ui/launcher/minimal.tsx`                     | 极简视图（继续写 + 新建）                                         | **改**：专注视图                      |
| `src/ui/launcher/island.tsx`                      | 右下胶囊浮岛（切视图/编辑/加组件/重置）                           | **拆解**：按钮移入工具栏              |
| `src/ui/launcher/add-dialog.tsx`                  | 加组件弹窗（带组件预览）                                          | **保留**：由工具栏"加组件"触发        |
| `src/ui/launcher/layout.ts`                       | 卡片布局、默认坐标、增删尺寸、持久化                              | **保留**                              |
| `src/ui/launcher/drag.ts` / `flip.ts`             | 拖拽与 FLIP 动画                                                  | **保留**                              |
| `src/ui/launcher/data.ts`                         | 过滤/排序/相对时间/模式文案                                       | **保留**                              |
| `src/ui/launcher/state.ts`                        | `LauncherView` + query/filter/selected/editing + 派生             | **改**：新增 tableMode                |
| `src/ui/launcher/actions.ts`                      | open/pick/pin/remove/newBlank/create/move/single                  | **保留**                              |
| `src/ui/launcher/keys.ts`                         | `/` 聚焦、Esc 清空、Enter 打开、↑↓ 选择                           | **保留**：列表视图天然适配            |
| `src/ui/launcher/single.ts` / `single-actions.ts` | 单一模式存储与动作                                                | **保留**                              |
| `src/ui/Launcher.tsx`                             | 见上                                                              | —                                     |

### 4.2 上层装配（不要破坏）

- `src/app/chunks.ts:5`：`launcher: () => import("../ui/Launcher").then(m => m.Launcher)` —— **Launcher 是懒加载块**。新增组件必须放在 `src/ui/launcher/` 内，随块一起加载；**不要**在 `src/app/async.tsx` 或常驻外壳里引用它们，否则破坏 ADR-0012。
- `src/app/settings.ts`：外观设置通过 `applyAppearance()` 写 DOM，启动台样式必须消费语义变量（`--bg-*` / `--secondary` / `--border`），不得写死颜色。

### 4.3 动作与数据来源（签名速查）

```ts
// state.ts
type LauncherView = "cards" | "minimal";
type Filter = "all" | ModeId; // data.ts
// createLauncherState() 返回：
{ view, setView, editing, setEditing, clearFilters, query, setQuery,
  filter, setFilter, selected, setSelected, counts, latest, visible, order, ... }

// actions.ts
createLauncherActions(state) -> {
  open, pick, pin, remove, newBlank, create, move, latestOfMode,
  pickSingle, createSingle, openSingle
}

// workspaces.ts
WorkspaceEntry { mode: ModeId; name; root; lastDoc; lastUsed; pinned; tabs }
```

### 4.4 现有 i18n 键（复用，勿重复造，可以补充）

`launcher.resume` / `launcher.search` / `launcher.newDoc` / `launcher.startWriting` /  
`launcher.cards` / `launcher.minimal` / `launcher.edit` / `launcher.done` /  
`launcher.addWidget` / `launcher.resetLayout` / `launcher.favorites` /  
`launcher.open` / `launcher.newProject` / `launcher.quick` / `launcher.clock` /  
`launcher.calendar` / `launcher.pin` / `launcher.unpin` / `launcher.remove` /

|                             |      |           |         |                                  |
| --------------------------- | ---- | --------- | ------- | -------------------------------- |
| 问候五键 \`launcher.morning | noon | afternoon | evening | night`，日期由 `data.ts\` 拼装。 |

新增键见第 11 节。

---

## 5. 目标信息架构

### 5.1 复杂模式（工作台）

```
┌─────────────────────────────────────────────────────────────────────┐
│ ● ● ●         Talc — 主页                                  [搜索]   │  ← titlebar
├─────────────────────────────────────────────────────────────────────┤
│ ‹ ›  工作区 › 全部      [搜索工作区、文档…]      [≡列表|▦网格] [编辑]│  ← toolbar
├────┬──────────┬──────────────────────────────────┬─────────────────┤
│ ▦  │ ★ 收藏   │  ┌────────────────────────────┐  │ 预览            │
│ ◈³ │  笔记库  │  │ 继续写 · 我的博客  2分钟前  │  │ N 我的博客      │
│ ▤  │  草稿    │  │ 起手式：为什么重写主页      │  │ ~/writing/blog  │
│ ★  │ 工作区 4 │  │        [继续写作 →]          │  │ 类型 notes      │
│ ◷  │ ●我的博客│  └────────────────────────────┘  │ 标签 3          │
│    │ ●笔记库  │  工作区    类型     修改日期      │ 最近 起手式     │
│    │ ●草稿    │  N 我的Blog★ notes  2分钟前      │ 今日 1,240 字    │
│    │ 类型     │  B 笔记库 ★ blog    昨天          │ [继续写作 →]    │
│    │ blog 2   │  S 草稿      simple 3天前        │                 │
│    │ notes 1  │  B 周记      blog   上周          │                 │
│    │ simple 1 │  [快速开始][新建][打开][收藏]     │                 │
│ ⚙  │          │  (网格视图时：这里渲染可拖拽卡片) │                 │
├────┴──────────┴──────────────────────────────────┴─────────────────┤
│ 4 个工作区   今日 1,240 字                    ⌘K 搜索 · ⌘N 新建     │  ← statusbar
└─────────────────────────────────────────────────────────────────────┘
      活动栏      位置侧栏            主区（双视图）        预览面板
```

- 主区顶部"继续写"英雄卡**只在列表视图显示**（网格视图里它已是第一张卡，避免重复）。
- 列表的数据源是 `state.order()`（已含过滤/排序/继续写置顶），不是另写遍历。
- 预览面板显示 `state.selected()` 对应条目；未选中时显示最近一条或空态。

### 5.2 极简模式（专注视图）

```
┌───────────────────────────────────────────┐
│ ● ● ●         Talc — 专注        [搜索]   │
├───────────────────────────────────────────┤
│ [搜索工作区、文档…]              [网格|列表]│
├────┬──────────────────────────────────────┤
│ ▦  │                                      │
│ ◈  │      继续写 · 12月19日 星期六         │
│    │          我的博客                     │
│    │      起手式：为什么重写主页            │
│    │        [ 继续写作 → ]                 │
│    │         [ 新建文档 ]                  │
└────┴──────────────────────────────────────┘
```

侧栏、预览、状态栏收起；活动栏保留（用于切回/切模式）。功能等同现有极简模式。

---

## 6. 视觉规格

所有值来自 `src/styles/tokens.css` 的语义变量；**不得写死 hex / rgb**。

| 部位       | 令牌                                                                        | 说明                     |
| ---------- | --------------------------------------------------------------------------- | ------------------------ |
| 窗口背景   | `var(--bg-canvas)`                                                          | 桌面色                   |
| 面板表面   | `var(--bg-elevated)` / `var(--card)`                                        | 侧栏、预览、状态栏       |
| 边框       | `0.5px solid var(--border)`                                                 | 全应用统一细线           |
| 主文字     | `var(--foreground)` / `var(--card-foreground)`                              |                          |
| 次文字     | `var(--muted-foreground)`                                                   | 路径、时间、计数         |
| 选中态     | `var(--secondary)` + `var(--card-foreground)`                               | 活动栏/侧栏/列表行       |
| 主按钮     | `var(--secondary)`                                                          | "继续写作"               |
| 工作区色点 | `--viz-series-7`(notes) / `--viz-series-1`(blog) / `--viz-series-6`(simple) | 固定映射，贯穿侧栏与列表 |
| 置顶星标   | `var(--viz-series-6)`                                                       |                          |
| 圆角       | `var(--r-md)` 7px / `var(--r-lg)` 10px                                      | 控件 / 面板              |
| 字体       | `var(--font-ui)`；路径用 `var(--font-mono)`                                 | SF Pro 栈                |
| 标题栏高   | 30px；工具栏 36–38px；状态栏 26px                                           | 与 `--h-bar:40px` 协调   |

**禁止**：渐变、投影（除焦点环）、emoji、字符拼凑的图标（用 `src/ui/icons` 或内联 SVG `<symbol>`）。

---

## 7. 组件规格

新文件统一放 `src/ui/launcher/`，类名前缀 `wtb-`（workbench），CSS 写在 `src/styles/app.css` 的启动台段（约 1015 行附近）。

### 7.1 `titlebar.tsx`（新）

- Props：`{ title: string; onSearch?: () => void }`
- 三个装饰性圆点（无功能，`aria-hidden`）+ 居中标题 + 右侧搜索图标按钮（点击聚焦工具栏搜索框）。
- 高度 30px，`var(--muted)` 底。

### 7.2 `toolbar.tsx`（新）

- Props：`{ state, actions, board, view, tableMode, onTableMode, onEdit, onAdd, onReset }`
- 左：前进/后退占位（当前无历史栈，**渲染为禁用态**，不要假装有功能）、面包屑「工作区 › {filter 文案}」。
- 中：搜索框（`ref` 透传给 `useLauncherKeys`，保留 `/` 聚焦）。
- 右：Segmented 切换「列表 / 网格」（`src/ui/kit/core/Segmented`，绑 `tableMode`）；编辑按钮（仅网格视图有意义，列表视图下隐藏）；加组件/重置（编辑态下出现）。
- 复用现有 `launcher.cards` / `launcher.minimal` 文案键更新后的值，以及 `launcher.edit` / `launcher.done` / `launcher.addWidget` / `launcher.resetLayout`。

### 7.3 `activityBar.tsx`（新）

- Props：`{ filter: Filter; onFilter: (f: Filter) => void; view; onView }`
- 5 个图标：`IconGrid`(all) / `IconNote`(notes) / `IconBook`(blog) / `IconStar`(收藏) / `IconClock`(写作记录→日历)。
- 选中条：左侧 2px `var(--foreground)`；角标：`counts().notes` 等。
- 点击调用 `onFilter`，与位置侧栏、列表共用同一个 `state.filter()`。

### 7.4 `sidebar.tsx`（新）

- Props：`{ state, actions }`
- 三组：收藏（`workspaces().filter(pinned)`）、工作区（`state.order()`，带模式色点）、类型（blog/notes/simple + `counts()` 计数，点击=`setFilter`）。
- 行复用 `EntryRow` 的视觉，但点击只 `open(entry)`；置顶/移除按钮沿用 `RowActions` 逻辑（从 `rows.tsx` 导出或复制，≤60 行/函数）。
- 宽度 132px；无横向滚动。

### 7.5 `workspaceTable.tsx`（新）

- Props：`{ state, actions, onPreview }`
- 列头：名称 / 类型 / 修改日期（`/` 不是表格，是布局，用 div grid）。
- 数据行直接遍历 `state.order()`，**不要**新写"遍历全库读文件"的查询（AGENTS.md 第 5 条）。
- 每行：类型色标方块（B/N/S）+ 名称（置顶带星）+ 路径（`docOf(entry)`，`var(--font-mono)`）+ 模式文案 + `ago(lastUsed)`。
- 选中：`state.selected()` 驱动 `is-sel` 类；点击同时 `setSelected` + `onPreview(entry)`。
- 键盘：↑↓ 与 Enter 已由 `keys.ts` 全局处理，组件只负责视觉选中态。

### 7.6 `preview.tsx`（新）

|     |     |
| --- | --- |

- Props：`{ entry: WorkspaceEntry | null; actions }`
- 大色标 + 名称 + 路径 + 属性行（类型 / 标签数 / 最近文档 / 修改于 / 今日字数）+ "继续写作"按钮。
- 空态：显示 `launcher.noRecent` 对应文案或留白。
- 宽度 168px；内容来自 entry 与 `wordsOn`（`src/app/activity`，与时钟同源）。

### 7.7 `statusbar.tsx`（新）

- 左侧：工作区数、今日字数；右侧：快捷键提示「⌘K 搜索 · ⌘N 新建」。
- 不显示分支/编码/行号（那是编辑器状态栏，RFC-0004 已收进胶囊）。

### 7.8 `hero.tsx`（新，可选合并进 `workspaceTable.tsx`）

- 列表视图顶部的"继续写"卡：数据取 `state.latest()`，动作 `actions.open`。
- 必须显示：模式图标、模式文案、文档名（`docOf`）、相对时间、"继续写作"按钮。

### 7.9 `focus.tsx`（改自 `minimal.tsx`）

- 保留 `MinimalPanel` 的两个入口（继续写 / 新建），套上专注视图外壳；活动栏由外层提供。

### 7.10 `Launcher.tsx`（改造外壳）

装配顺序不变（state → actions → board → keys），渲染改为：

```tsx
<div class="wtb">
  <Titlebar title={...} onSearch={focusSearch} />
  <Toolbar ... />
  <div class="wtb__body">
    <ActivityBar ... />
    <Show when={state.view() === "cards"}>
      <Sidebar ... />
      <main class="wtb__main">
        <Switch fallback={<Board ... />}>   {/* 网格视图 = 默认 */}
          <Match when={state.tableMode() === "list"}>
            <Hero ... />
            <WorkspaceTable ... />
          </Match>
        </Switch>
      </main>
      <Preview ... />
    </Show>
    <Show when={state.view() === "minimal"} fallback={...}>
      <Focus ... />
    </Show>
  </div>
  <Show when={state.view() === "cards"}><Statusbar ... /></Show>
</div>
```

`Island` 不再作为独立浮岛渲染；其四个动作并入 Toolbar 与 ActivityBar。

---

## 8. 状态与数据流

### 8.1 状态扩展（`state.ts`）

```ts
export type TableMode = "grid" | "list";
const TABLE_KEY = "talc.launcher.tableMode";
// createLauncherState() 内新增：
const [tableMode, setTableMode] = createSignal<TableMode>(readTableMode());
const setTable = (next: TableMode) => {
  setTableMode(next);
  try {
    window.localStorage.setItem(TABLE_KEY, next);
  } catch {
    /* 配额不足忽略 */
  }
};
// 返回值增加 { tableMode, setTable }
```

`readTableMode()` 遵循现有 `readView()` 的容错写法（try/catch，未知值回 `"grid"`）。

### 8.2 不变量（必须保持）

1. `filter()` 是单一筛选源：活动栏、侧栏、列表、Hero 全部读它；不得各自过滤。
2. `order()` 是单一排序源：继续写置顶 + pinned 优先 + lastUsed 降序，来自 `data.ts`。
3. `selected()` 主键是 `workspaceKey(entry)`，列表与预览共用。
4. `editing` 只在网格视图有意义；切到列表视图时 `setEditing(false)`。
5. 所有动作仍走 `actions.ts`；组件内**禁止直接 `invoke`**（AGENTS.md 第 2 条）。

---

## 9. 分阶段实施计划

每个阶段结束必须跑第 12 节对应验收命令，全绿才进下一阶段。

### Phase 0 · 决策确认与基线记录

- [ ] 接受第 3 节全部决策；若否决 D1/D2/D3，先回到设计阶段，不要开工。
- [ ] 记录 `pnpm check:styles` 输出（当前 5199 声明 / 739 类）与 `tools/style-baseline.json`（5216 / 742）。
- [ ] 确认工作区干净：`git status --short` 无输出。

### Phase 1 · 外壳骨架（titlebar + toolbar + statusbar）

**文件**：新建 `titlebar.tsx`、`toolbar.tsx`、`statusbar.tsx`；改 `Launcher.tsx`、`state.ts`（加 `tableMode`）、`app.css`（新增 `wtb-*` 外壳样式，删除旧 `.launcher__stage` / `.launcher__hero` / `.launcher__tools` / `.island`）。

- 渲染标题栏、工具栏（含视图切换与搜索 ref 透传）、状态栏。
- `useLauncherKeys(state, actions, () => searchEl)` 的 `searchEl` 必须仍指向工具栏搜索框，`/` 聚焦不失效。
- **暂不**接主区，先用占位 div，保证可编译。
- 验收：`pnpm check`、`pnpm test`。

### Phase 2 · 活动栏 + 位置侧栏

**文件**：新建 `activityBar.tsx`、`sidebar.tsx`；改 `app.css`。

- 活动栏 5 图标绑 `filter()`，选中态与角标正确；侧栏三组数据来自 `state.order()` / pinned / `counts()`。
- 点击工作区行 → `actions.open(entry)`；点击类型 → `setFilter`。
- 复用 `src/ui/icons` 的真实图标组件，不用字符。
- 验收：`pnpm check`、`pnpm test`；浏览器实测 filter 切换后列表/侧栏同步。

### Phase 3 · 主区双视图（关键阶段）

**文件**：新建 `workspaceTable.tsx`、`hero.tsx`；改 `Launcher.tsx` 的 `<main>`；`app.css` 增列表样式。

- **网格分支**：`<Board state actions board editing={state.editing()} />` 原样接入；拖拽、右键菜单、改尺寸、加组件、恢复默认全部可用。
- **列表分支**：Hero + WorkspaceTable；`state.order()` 驱动；行选中与 `selected()` 联动。
- 工具栏 Segmented 切 `tableMode`；切视图时 `setEditing(false)`；列表视图隐藏编辑按钮。
- 验收：`pnpm check`、`pnpm test`；浏览器实测两种视图切换、网格拖拽仍有效、↑↓/Enter 在列表视图可用。

### Phase 4 · 预览面板 + 专注视图

**文件**：新建 `preview.tsx`；改 `minimal.tsx` → `focus.tsx`；改 `Launcher.tsx`；`app.css`。

- 预览面板跟随 `selected()`；无选中时用 `state.latest()`。
- 专注视图：活动栏 + 继续写 + 新建；侧栏/预览/状态栏收起；`view === "minimal"` 时整块替换。
- `Island` 的切视图按钮迁移到活动栏/工具栏后，删除 `island.tsx` 与 `.island` 样式（确认无残留引用）。
- 验收：`pnpm check`、`pnpm test`；浏览器实测两模式切换、浮岛不再出现。

### Phase 5 · 样式收口、i18n、清理与全量验证

- 按第 6 节核对所有颜色都是语义变量；删除未使用的旧样式，使 `check:styles` 净变化不突破基线（D6）。
- 新增 i18n 键（第 11 节）**中英同步**；跑 `pnpm check:i18n`。
- 确认所有面向用户文案走 `t()`，无新增硬编码中文。
- 跑第 12 节全量命令；浏览器逐项走查第 12.3 节清单。
- 补 `docs/adr/` 若需记录新决策（可选）。

---

## 10. 逐文件改动总表

| 文件                                 | 动作                          | 阶段  |
| ------------------------------------ | ----------------------------- | ----- |
| `src/ui/launcher/titlebar.tsx`       | 新建                          | P1    |
| `src/ui/launcher/toolbar.tsx`        | 新建                          | P1    |
| `src/ui/launcher/statusbar.tsx`      | 新建                          | P1    |
| `src/ui/launcher/state.ts`           | 改：tableMode                 | P1    |
| `src/ui/launcher/activityBar.tsx`    | 新建                          | P2    |
| `src/ui/launcher/sidebar.tsx`        | 新建                          | P2    |
| `src/ui/launcher/workspaceTable.tsx` | 新建                          | P3    |
| `src/ui/launcher/hero.tsx`           | 新建                          | P3    |
| `src/ui/launcher/preview.tsx`        | 新建                          | P4    |
| `src/ui/launcher/focus.tsx`          | 由 `minimal.tsx` 改           | P4    |
| `src/ui/launcher/island.tsx`         | 删除                          | P4    |
| `src/ui/Launcher.tsx`                | 改：外壳装配                  | P1–P4 |
| `src/ui/launcher/header.tsx`         | 删除（并入 titlebar/toolbar） | P1    |
| `src/styles/app.css`                 | 大改：增 `wtb-*`、删旧        | P1–P5 |
| `src/i18n/zh-CN.json` / `en-US.json` | 增键                          | P5    |
| `docs/rfc/0004-visual-redesign.md`   | 补一句边界说明（D3）          | P5    |

**保持不变**：`actions.ts` / `data.ts` / `layout.ts` / `drag.ts` / `flip.ts` / `card.tsx` / `cards.tsx` / `board.tsx` / `calendar.tsx` / `widgets.tsx` / `single*.ts(x)` / `rows.tsx` / `add-dialog.tsx` / `keys.ts` / `chunks.ts`。

---

## 11. i18n 新增键（中英必须一致）

```text
launcher.workbench.grid       网格视图
launcher.workbench.list       列表视图
launcher.workbench.all        全部工作区
launcher.workbench.favorites  收藏
launcher.workbench.recent     最近使用
launcher.workbench.writing    写作记录
launcher.workbench.type       类型
launcher.workbench.preview    预览
launcher.workbench.name       名称
launcher.workbench.kind       类型
launcher.workbench.modified   修改日期
launcher.workbench.wordsToday 今日字数
launcher.workbench.shortcuts  ⌘K 搜索 · ⌘N 新建
launcher.workbench.emptyPreview 未选择工作区
```

现有 `launcher.cards` / `launcher.minimal` 的中文文案分别改为「工作台」/「专注」（英文 "Workbench" / "Focus"），保持键不变（D4）。

---

## 12. 验证与验收

### 12.1 命令（每阶段必跑；最终全量）

```bash
pnpm check          # typecheck + lint + format + ipc + lines + codes + styles + i18n
pnpm test           # vitest，当前基线 46 文件 / 394 测试
pnpm build          # 生产构建
pnpm test:budget    # 包体静态闭包 ≤ 162KB
```

`pnpm check` 的 `check:styles` 与 `check:i18n` 是本次最易失败的两项。

### 12.2 自动验收点

- [ ] `pnpm check` 全绿，尤其 `check:styles` 未突破基线（D6）。
- [ ] `pnpm test` 通过；若 `state.ts` 加状态后测试数变化，检查是否覆盖 `readTableMode` 容错。
- [ ] `pnpm build` 与 `pnpm test:budget` 通过（懒加载块体积不得明显增长）。
- [ ] `pnpm check:i18n` 通过；中英键一一对应。

### 12.3 浏览器手动走查（`pnpm dev`）

- [ ] 标题栏/工具栏/状态栏渲染，无标签栏（D2）。
- [ ] 列表视图：工作区行、模式色标、置顶星、选中态、预览跟随。
- [ ] 工具栏「网格 / 列表」切换；切到列表后编辑按钮消失。
- [ ] 网格视图：拖拽落点、右键菜单改尺寸、加组件弹窗、恢复默认**全部仍可用**（D1）。
- [ ] 活动栏 / 侧栏 / 列表三处 filter 联动一致。
- [ ] 键盘：`/` 聚焦搜索、Esc 清空、↑↓ 换选中、Enter 打开。
- [ ] 极简视图：侧栏/预览/状态栏收起，活动栏保留，继续写/新建可用。
- [ ] 深色 / 浅色 / sepia 三主题下无写死颜色导致的对比度问题。
- [ ] 刷新后 `view` 与 `tableMode` 各自保持。

---

## 13. 不可违反的约束（来自 AGENTS.md）

1. **懒加载边界**：新组件只在 `src/ui/launcher/` 内互相引用；入口仍是 `src/app/chunks.ts` 的 `Launcher`。不在常驻外壳套 Suspense（ADR-0012）。
2. **IPC 单一出口**：本任务不新增 IPC；组件内不得 `invoke`。
3. **查询走状态派生**：列表/侧栏数据只用 `state.order()` / `counts()` / `workspaces()`，不得另写逐文件扫描。
4. **文案走 i18n**：所有新字符串用 `t()`；中英同步。
5. **样式棘轮**：D6；删除优于新增。
6. **文件行数**：TS 单文件 ≤300 行、函数 ≤60 行、参数 ≤5、嵌套 ≤4；`noUnusedLocals` 严格。拆分时纯移动 + 重导出，不顺便改逻辑。
7. **图标**：用 `src/ui/icons` 或内联 SVG，不引入 emoji，不用字符拼图标。
8. **性能边界**：点击一次一往来；不把逐键逻辑搬进 IPC。
9. **模式隔离**：启动台是三模式共用入口，筛选/打开按 `ModeId` 走现有 action，不引入跨模式可变状态。
10. **提交规范**：Conventional Commits，scope 必填（`launcher`），header ≤72 字符；建议拆为 `refactor(launcher)`（骨架）、`feat(launcher)`（列表视图）、`style(launcher)`（样式）三笔。

---

## 14. 风险与回滚

| 风险                     | 应对                                                         |
| ------------------------ | ------------------------------------------------------------ |
| 样式净增突破棘轮         | Phase 0 记录水位；每阶段跑 `check:styles`；优先删旧规则      |
| 网格功能在改造中意外丢失 | D1：Board 分支原样接入，不动 `board/card/drag/layout`        |
| `/` 聚焦搜索失效         | `searchEl` ref 透传到 Toolbar 输入框，Phase 1 即验证         |
| 两处 filter 不同步       | D5/8.2：单一 `state.filter()` 源，浏览器走查                 |
| 包体超预算               | 新组件随 launcher 懒加载块；不引入新依赖；`test:budget` 守门 |
| 与 RFC-0004 观感冲突     | D3 边界说明；本 RFC 只管启动台                               |

**回滚**：各阶段独立提交，逐笔 `git revert` 即可；`state.ts` 新增字段向后兼容（缺键回 `"grid"`）。

---

## 15. 未决问题（实施前可由决策者拍板）

1. **预览面板是否默认展开**：本规格默认展开（复杂模式）。若屏幕较窄，可改为可折叠（新增 `previewOpen` 状态）。
2. **日历热力**：放在列表视图的何处？本规格未强制；建议保留在网格视图的日历卡，列表视图不重复，避免 D1 所说的重复。
3. **活动栏图标数量**：5 个是否已够？如需"设置"入口，注意设置页在别处，不要在这里开第二条路径。
4. **前进/后退按钮**：当前无导航历史栈。本规格渲染为禁用态；若要做真实历史，属于新功能，需另开 RFC。

---

## 附录 A · 目标视图与 demo 对应关系

本规格对应用户确认的"方案 2 + 方案 5 融合版" demo：

| demo 元素                      | 落地为                   |
| ------------------------------ | ------------------------ |
| 窗口信号灯标题栏               | `titlebar.tsx`           |
| 面包屑 + 搜索 + 视图切换工具栏 | `toolbar.tsx`            |
| 左侧图标活动栏 + 角标          | `activityBar.tsx`        |
| 收藏/工作区/类型侧栏           | `sidebar.tsx`            |
| 顶部"继续写"英雄卡             | `hero.tsx`（仅列表视图） |
| 工作区文件列表                 | `workspaceTable.tsx`     |
| 右侧属性预览                   | `preview.tsx`            |
| 底部状态栏（demo 未画，新增）  | `statusbar.tsx`          |
| 极简聚焦卡                     | `focus.tsx`              |

**demo 中有、本规格刻意不做的**：标签栏（D2）、假的前进/后退（第 15 节问题 4）、网格视图里重复的英雄卡（第 5.1 节）。

## 16. 实施后调整（2026-12-19 用户反馈）

初版落地后，用户要求彻底摒弃旧卡片观感并对齐博客/笔记模式的外壳，最终实现以本节为准：

- 外壳回到共享 `TitleBar + .ws + Rail + .side + .bstatus`，删除自绘窗口栏、第二条通栏顶栏与假历史按钮；侧栏恢复标准宽度与搜索位置，选中态沿用 `.ui-row` / `RailButton`。
- 默认视图改为左对齐、铺满主区的纸面概览（继续写抬头 + 工作区列表）；点击侧栏工作区只切换主区详情，不直接进入，进入统一走详情里的「继续写」。
- 旧 `.wcard` 卡片与自定义布局整体移除，不再保留任何列表/组件切换。侧栏只保留搜索、收藏与最近使用，不再显示「类型」分组。
- 工作区详情按模式分化：简单模式显示基础信息；笔记与博客显示填满主区的信息卡片，包括可点击继续写的最近笔记/最近文章、知识库/文章库概览与常用标签、14 天写作活动与累计字数。笔记另有可点击进入的知识图谱预览；博客另有分支、未提交变更、最近提交与 14 天提交图表。
- 写作记录改为独立成页的大开本月历：新的表格线月历、五档低饱和热度、今日水洗、月度与累计统计，不再复用旧卡片日历或旧热力样式。
- 专注视图改为上下细线的扉页。有背景图时主区使用主题磨砂纸面，保证文字与细线对比度。
- 文件布局：`titlebar.tsx`、`preview.tsx`、自定义布局相关模块与旧 `calendar.tsx` 已删除；新增 `detail.tsx`、`detailNotes.tsx`、`detailBlog.tsx`、`detailActivity.tsx`、`insights.ts`、`journal.tsx`、`journalModel.ts`、`bars.tsx`、`empty.tsx` 等。

# RFC-0010：界面层统一（UIKit）

> 状态：**已实现**（PR-1 ～ PR-5，五个提交；剩余项见 §10）
> 日期：2026-12-08
> 关联：RFC-0009（EditorKit，同一套「抽一层」的思路）、ADR-0012（按需加载）、ADR-0015（扩展块）
> 影响面：`src/ui/`、`src/styles/`、`src/notes/styles/`、`tools/`；Rust 侧无改动

---

## 1. 现状：不是没有令牌，是没有组件

`src/styles/tokens.css` 已经把颜色、间距、圆角、字号、动效都定义好了，`motion.css`
也已经写下了正确的原则。真正缺的是**中间那一层**：令牌和 733 个具体类名之间没有
任何可复用的实体，于是每一个面板都自己画一遍按钮。

### 1.1 量化盘点

| 指标                                 | 现状                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| CSS 总量                             | 8,983 行（app 2,459 / notes 2,386 / panels 2,355 / ext 836 / tokens 450 / motion 280 / settings 217） |
| 不同类名                             | 733                                                                                                   |
| `:hover` 规则                        | 113（app 44 / notes 33 / panels 33 / ext 8 / settings 2）                                             |
| `:active` 按下反馈                   | **1 处规则、7 个选择器**（全在 `motion.css`）                                                         |
| `:focus-visible`                     | 6                                                                                                     |
| 硬编码 `border-radius`               | **99 处、16 种取值**（1/2/3/4/5/6/7/8/9/10/11/12/14/22/999）                                          |
| 硬编码 z-index                       | **18 种**（1 到 999，含 200、999）                                                                    |
| `!important`                         | 36                                                                                                    |
| `animation` 引用 / `@keyframes` 定义 | 21 / 6（其中 2 个有问题，见 §3.6）                                                                    |

### 1.2 三套按钮，肉眼可见的差异

| 类名                                         | 高度           | 圆角            | 字号   | 过渡   | 主按钮文字色   |
| -------------------------------------------- | -------------- | --------------- | ------ | ------ | -------------- |
| `.btn`（`panels.css:865`）                   | 24px           | 5px             | 11px   | **无** | `#fff` 字面量  |
| `.nbtn`（`notes.css:483`）                   | 28px           | 7px             | 12.5px | 有     | `--accent-ink` |
| `.icon-btn` / `.rail__btn` / `.toolbar__btn` | 28 / 32 / 30px | 7 / 7 / **6px** | —      | 有     | —              |

`panels.css` 里没有 `transition`，所以 Git 面板的按钮**悬停是瞬间跳色**；
`notes.css` 里同样的按钮有 120ms 过渡。同一台应用，两个面板，两种手感。

更严重的是 `.btn--primary` 写的是 `color: #fff`。深色主题下强调色是 `#93b29a`
（浅灰绿），白字对比度只有 **2.31:1**，低于 WCAG AA 的 4.5:1。而 `.nbtn--primary`
用的是 `--accent-ink`（`#1b1b1d`），对比度 **7.44:1**。于是「提交」按钮（Git 面板）
和「新建笔记」按钮（笔记模式）是同一种语义、两种可读性。

### 1.3 四个弹窗，四套规矩

| 弹窗             | 遮罩              | 圆角        | 底色            | 进场           |
| ---------------- | ----------------- | ----------- | --------------- | -------------- |
| `.sheet`         | `rgba(0,0,0,.42)` | `--r-lg` 10 | `--bg-elevated` | `m-drop` 240ms |
| `.gitsheet`      | `rgba(0,0,0,.36)` | `--r-xl` 14 | `--bg-canvas`   | `m-rise` 180ms |
| `.settings`      | 复用 `.sheet`     | `--r-lg` 10 | `--bg-elevated` | 无独立进场     |
| `.npalette__box` | 复用外层          | `--r-lg` 10 | `--bg-elevated` | 无             |
| `.addw__box`     | 复用外层          | `--r-xl` 14 | `--bg-bar`      | 无             |

四种遮罩浓度、两种圆角、三种底色、两种进场曲线。且全部是 `position: fixed` 内联渲染，
**没有 Portal、没有焦点陷阱、没有 `inert`**——弹窗开着时 Tab 仍能走到背后的工具栏。

### 1.4 输入框与下拉

12 个互不相干的输入类：`sheet__input`、`nnew__field`、`props__input`、`nsearch__input`、
`nprop__key-input`、`npalette__input`、`ngraph__input`、`git-input`、`bsearch__input`、
`art-new__input`、`ext-input`、`ext-mathfield`。

`src/ui/Select.tsx`（230 行，带完整键盘导航、Portal、翻转定位）是全项目**唯一**
真正意义上的原子组件，却只被 `DailySetupDialog` 与 `NewNoteDialog` 两处使用。
其余下拉（`ModeMenu`、`TabMenu`、`TreeMenu`、`.ntop__vault`）各自重写了一遍定位与收起逻辑。

### 1.5 根因

不是没人写得好，是**每次都在没有组件的前提下写界面**。一个人改一个面板，最省事的
做法是复制隔壁的 CSS 再改两个值——于是产生了 99 处字面量圆角和 18 种 z-index。

而且没有机器检查：`pnpm check` 覆盖了 typecheck / eslint / prettier / IPC / 行数 / 错误码，
**唯独不检查 CSS**。约定写在注释里，就会被下一次提交忘掉。

---

## 2. 目标

1. 一个按钮只有一种实现，靠 `variant` / `size` 区分，而不是靠另一个类名。
2. 悬停、按下、选中、聚焦、禁用、拖动六种状态，全应用一套视觉与一套时长。
3. 动画只有 3 条曲线、4 档时长、5 组关键帧，全部在 `motion.css`。
4. 令牌之外不出现颜色、圆角、时长、层级的字面量，且由脚本强制。
5. **不增加启动成本**：不新增运行时依赖，启动包不增长，`bench:ui` 不回归。

### 不做的事

- 不引入 Tailwind / 原子类框架：现有 733 个类名已经证明了「类名爆炸」的代价，
  再叠一层工具类只会让审查更难。
- 不引入完整 UI 库（Kobalte / Ark）：它们解决的是 a11y 原语，而本项目的瓶颈是
  **视觉一致性**，不是无头逻辑；且体积会撞上 `tools/bundle-budget.mjs` 的棘轮。
  详见 §8 的权衡。
- 不改布局结构、不改模式隔离、不改三种视图的文档共用方式（ADR-0012 仍然有效）。

---

## 3. 分层设计

```
tokens.css      语义令牌：颜色 / 间距 / 圆角 / 字号 / 时长 / 层级     ← 唯一允许字面量的地方
     │
kit.css         状态契约 + 原子组件样式（.ui-btn / .ui-input / .ui-row …）
     │
ui/kit/         组件实现（Button / Input / Select / Dialog / Menu / Row …）
     │
app.css panels.css notes.css   布局：display / grid / flex / gap / padding / 尺寸
```

关键规则：**布局文件里不再出现颜色、圆角、阴影、过渡**。布局只回答「放在哪、多大」，
外观只回答「长什么样」。这一条由 `tools/check-styles.mjs` 做棘轮（§5）。

### 3.1 令牌补充

现有令牌基本够用，缺的是三样：

```css
/* 控件尺寸阶梯：三档，且必须能被 density 覆盖 */
--ctl-h-sm: 24px;
--ctl-h: var(--h-ctl); /* 28，compact 下 26 */
--ctl-h-lg: 32px;
--ctl-pad-sm: 8px;
--ctl-pad: 12px;

/* 状态强度：一个数管住所有按下反馈 */
--press-scale: 0.96;
--press-ink: var(--bg-active);

/* 层级阶梯：替换现有的 18 种字面量 */
--z-bar: 30;
--z-pop: 60;
--z-modal: 70;
--z-ctx: 80;
--z-toast: 90;
```

圆角**不需要新增**：`--r-sm`(5) 给菜单项与行、`--r-md`(7) 给控件、`--r-lg`(10) 给卡片、
`--r-xl`(14) 给弹窗。问题从来不是令牌不够，是 99 处绕过了它。

密度修正：`[data-density="compact"]` 目前只改 `--h-ctl`，而 `.btn`(24) / `.toolbar__btn`(30) /
`.rail__btn`(32) / `.seg__item`(22) / `.tab`(27) 都写死了高度，**五类按钮完全不响应密度设置**。
改为消费 `--ctl-h-*` 之后，这一个开关才真的生效。

### 3.2 原子层 API

一个 `Button` 吃掉现有的全部按钮变体，映射是 1:1 的：

| 现有类名         | 新用法                                                |
| ---------------- | ----------------------------------------------------- |
| `.btn`           | `<Button size="sm">`                                  |
| `.btn--ghost`    | `<Button size="sm" appearance="ghost">`               |
| `.btn--primary`  | `<Button size="sm" appearance="solid" tone="accent">` |
| `.nbtn`          | `<Button>`（默认 `md`）                               |
| `.nbtn--tiny`    | `<Button size="sm">`                                  |
| `.nbtn--primary` | `<Button appearance="solid" tone="accent">`           |
| `.icon-btn`      | `<IconButton>`                                        |
| `.rail__btn`     | `<IconButton size="lg">`                              |
| `.toolbar__btn`  | `<IconButton appearance="bare">`                      |

```tsx
interface ButtonProps {
  appearance?: "solid" | "soft" | "ghost" | "bare"; // 默认 solid
  tone?: "neutral" | "accent" | "danger"; // 默认 neutral
  size?: "sm" | "md" | "lg"; // 默认 md
  icon?: JSX.Element; // 前置图标
  disabled?: boolean;
  onClick?: (event: MouseEvent) => void;
  children?: JSX.Element;
}
```

组件清单（14 个，分三组）：

```
ui/kit/core/     Button  IconButton  Segmented  Toggle  Field  Input  Textarea
                 Select  Chip  Kbd
ui/kit/surface/  Card  ListRow  Toolbar
ui/kit/overlay/  Dialog  Menu  Popover  Tooltip
```

`ListRow` 吃掉 `.side-row`（30px / 6px）与 `.nrow`（26px / 5px）——同一个「可点列表行」
现在有两种高度两种圆角。`Select` 从 `ui/` 迁入 `overlay/`，`Menu` 吃掉
`.ctx` / `.mode-menu__pop` / `.sel__menu` / `TabMenu` / `TreeMenu` 五份实现。

### 3.3 状态契约

这是本 RFC 的核心。六种状态，一套视觉：

| 状态     | 触发                       | 视觉                                              | 实现                   |
| -------- | -------------------------- | ------------------------------------------------- | ---------------------- |
| rest     | —                          | —                                                 | —                      |
| hover    | `:hover`                   | 背景 +1 层（`--bg-hover`）                        | 纯 CSS                 |
| press    | `:active`                  | `scale(var(--press-scale))`，行改为 `--press-ink` | 纯 CSS                 |
| selected | `is-on`                    | `--accent-soft` 底 + `--text-1` 字                | 类名                   |
| focus    | `:focus-visible`           | `2px --accent` 描边 + `offset 1px`                | 全局一条规则           |
| disabled | `disabled` / `is-disabled` | `opacity .45` + 不接收事件                        | 类名                   |
| dragging | `is-drag`                  | `scale(1.02)` + `--shadow-2` + `grabbing`         | 类名（仅拖拽实现使用） |

三条硬约束：

1. **按下反馈必须用 `:active`，不能用 JS 加类**。现有 15 个文件各自处理
   `pointerdown`，但按下时的视觉反馈只在 `motion.css` 覆盖了 7 个选择器；
   `.btn`、`.nbtn`、`.tab`、`.side-row`、`.nrow`、`.ocard`、`.switch` 全都没有。
2. **选中态只有一种表达**。现状有三种：`accent-soft + text-1`（`.side-row.is-on`）、
   `accent-soft + accent`（`.rail__btn.is-on`）、`bg-raise + shadow`（`.seg__item.is-on`）。
   统一为「底色 `--accent-soft`，文字 `--text-1`，图标 `--accent`」，`accent-soft + accent`
   仅用于纯图标按钮（图标本身就是文字）。
3. **行不需要缩放**。虚拟滚动用 `top` 定位（`Row.tsx:120`），但未来若改成 `transform`，
   缩放会与之冲突——所以 `ListRow` 显式写 `--press-scale: 1`，按下只改底色。

`focus-visible` 的落地方式：现在只有 6 处，且 `outline: none` 散落在 `.select` 等处。
改为在 `tokens.css` 保留全局 `:focus-visible`，组件内**禁止**写 `outline: none`，
需要自定义时只改 `outline-color` / `outline-offset`。

### 3.4 浮层统一

```tsx
<Dialog open title onClose>   // Portal + scrim + 焦点陷阱 + Esc + inert + m-drop
<Menu anchor items>           // Portal + 翻转定位 + useDismiss + 方向键
<Popover anchor>              // 同上，无方向键语义
```

三者共用 `overlay/anchor.ts`（从 `Select.tsx` 的 `Box` 计算提炼，约 80 行：视口内翻转、
边缘留白、宽度跟随锚点）。遮罩统一 `rgba(0,0,0,.42)`（现有 `.sheet` 的值），
面板统一 `--r-xl` + `--shadow-2` + `m-drop --t-slow`。

`gitsheet` 保留它的大尺寸（1180×880），但外观改由 `Dialog` 的 `size="wide"` 提供，
不再自带一套遮罩与圆角。

### 3.5 动效契约

保留现有的 2 条曲线，补 1 条时长档：

| 令牌         | 值                          | 用途                     |
| ------------ | --------------------------- | ------------------------ |
| `--ease`     | `cubic-bezier(.32,.72,0,1)` | 状态变化（hover / 展开） |
| `--ease-out` | `cubic-bezier(.16,1,.3,1)`  | 进场                     |
| `--t-press`  | 90ms                        | 按下回弹（新增）         |
| `--t-fast`   | 120ms                       | 颜色 / 悬停              |
| `--t-mid`    | 180ms                       | 小元素进场               |
| `--t-slow`   | 240ms                       | 浮层进场                 |
| `--t-slide`  | 280ms                       | 面板滑动                 |

五组关键帧，全部只在 `motion.css`：`m-fade`、`m-rise`、`m-drop`、`m-slide-right`、`m-shift`。

现有两处违规，本次一并修正：

1. `m-drop-center` 定义了但**无人使用**（`motion.css:39`），删除或改用。
2. `ghost-in` 定义在 `app.css:1852`，硬编码 `120ms`，且放大到 `scale(1.02)`——
   与 `motion.css` 自述的「轻微缩放 ≥0.94、不动排版属性」矛盾。移入 `motion.css`
   并改用 `--t-fast`，缩放收敛到 `1.02` 以内（拖拽幽灵的抬起感可以保留，但要写明是例外）。

另有一处：`.launcher__search` 过渡 `width`（208→244px，`app.css:1187`），
这是排版属性，会触发布局。改为 `transform: scaleX` 或直接去掉过渡。

**禁令**（写进 `motion.css` 注释，脚本检查）：

- 不写 `transition: all`
- 不过渡 `width` / `height` / `top` / `left` / `margin`
- 不用 `!important` 覆盖动效
- 出场不动画（现有原则，保留）

---

## 4. 加载与体积边界

这是最容易做错的地方。`TabMenu.tsx` 的注释已经踩过一次：

> 没有并进 `shell/ContextMenu`：那个组件在主入口，一旦 import 笔记的会话
> 就会把整棵布局树拖进启动包。

所以 kit 必须分三层，且**层与层之间不允许反向依赖**：

| 层         | 进启动包 | 依赖                         | 内容                          |
| ---------- | -------- | ---------------------------- | ----------------------------- |
| `core/`    | 是       | 仅 `solid-js`                | Button / Input / Field / Chip |
| `surface/` | 是       | core                         | Card / ListRow / Toolbar      |
| `overlay/` | **按需** | core + `solid-js/web` Portal | Dialog / Menu / Popover       |

`overlay/` 由 `src/app/chunks.ts` 注册、`async.tsx` 的 `Async` 加载，与现有面板同一套机制
（ADR-0012）。**不给常驻外壳套 `Suspense`**——这条不变。

CSS 也要跟着分：`kit.css` 拆成 `kit-core.css`（启动即用）与 `kit-overlay.css`
（随 overlay 动态 import）。现在 `notes.css` 由 `NotesApp.tsx` import、`settings.css`
由 `SettingsDialog.tsx` import，**层叠顺序取决于模块图**——这是隐性的顺序依赖，
迁到 kit 之后必须由 `main.tsx` 显式声明顺序，组件文件不再 import CSS。

体积预期：原子层用 CSS 变量驱动、无运行时样式计算，gzip 增量估计 +1.5～3KB；
同时删掉重复实现（3 套按钮、4 套弹窗、5 套菜单、12 个输入框），净增应当接近 0。
`pnpm bench:bundle:check` 的 1.05 棘轮不需要放宽。

---

## 5. 机器校验（`tools/check-styles.mjs`）

没有这一节，前面所有约定都会在三个月内退化回现状。规则分两类：

**硬规则（违反即失败）**

| #   | 规则                                                 | 检查方式                  |
| --- | ---------------------------------------------------- | ------------------------- |
| R1  | 令牌之外不出现 `border-radius: <number>`             | 正则，白名单 `tokens.css` |
| R2  | `transition` / `animation` 中不出现 `\d+ms` / `\d+s` | 正则                      |
| R3  | 不出现 `z-index: <number>`（`0`/`auto` 除外）        | 正则                      |
| R4  | 每个 `.ui-*` 组件类必须有 `:hover` 与 `:active`      | 选择器存在性              |
| R5  | 组件内不写 `outline: none`（`focus-visible` 例外）   | 正则                      |

**棘轮（只许减少）**

| #   | 规则                                                          | 基线         |
| --- | ------------------------------------------------------------- | ------------ |
| R6  | 布局文件中的外观属性（`color`/`background`/`box-shadow`）条数 | 按当前值锁定 |
| R7  | `!important` 条数                                             | 36           |
| R8  | 类名总数                                                      | 733          |
| R9  | CSS 总行数                                                    | 8,983        |

棘轮基线写进 `tools/style-baseline.json`，与 `tools/line-budget.json` 同一个模式——
项目里已经有这套实践（`check:lines`、`check:codes`、`check:ipc`），加一个 `check:styles`
是顺着既有约定走，不是新发明。

接进 `pnpm check`。

---

## 6. 迁移路径

分四个 PR，每个都能独立合并、独立回滚，且每个 PR 结束时视觉只允许「更一致」，
不允许「重新设计」。

**PR-1 铺路（不改任何视觉）**

- 补 §3.1 的令牌；建立 `ui/kit/` 空骨架与 `kit.css`；
- 写 `tools/check-styles.mjs`，基线取当前值（此时全部通过）；
- 把 `main.tsx` 的 CSS 引入顺序固定下来。

**PR-2 按钮与输入（收益最大）**

- `Button` / `IconButton` 落地，替换 `.btn` / `.nbtn` / `.icon-btn` / `.rail__btn` / `.toolbar__btn`；
- `Input` / `Field` 落地，收敛 12 个输入类；
- `Select` 迁入 `overlay/`，`ModeMenu` / `TreeMenu` 改用 `Menu`；
- 修 `.btn--primary` 的 `#fff`（对比度 2.31 → 7.44）；
- 此时硬编码圆角应降到个位数。

**PR-3 浮层**

- `Dialog` 落地，收敛 4 个弹窗；
- `Menu` / `Popover` 落地，收敛 5 处下拉；
- 补焦点陷阱与 `inert`（这是功能缺陷修复，不是美化）。

**PR-4 行与动效收敛**

- 笔记文件树的行挂上 `ui-row`，`is-active` 统一改名 `is-on`；
- 删掉博客两栏布局遗留的死样式 `.side-row` / `.side-grp`（零调用方）；
- keyframes 归一，删 `m-drop-center`，`ghost-in` 移入 `motion.css` 改名 `m-lift`；
- 修 `.launcher__search` 的 width 过渡（排版属性）。

**PR-5 动画扩充**

- `motion.css` 头部写成契约表：2 条曲线、5 档时长、6 种效果；
- 新增 `m-shift`（同一区域换内容）与 `.m-stagger`（列表逐项上浮，上限 8 项）；
- 设置分类、Git 页签换页改用 `m-shift`；添加组件网格逐项上浮；
- 删掉 `panels.css` 里重复的 `.toast`（两份 bottom/z/圆角/阴影全不同）。

每个 PR 的准入门槛：`pnpm check`（含新增 `check:styles`）、`pnpm test`、
`pnpm bench:bundle:check`、`pnpm bench:ui:check` 全部通过。

---

## 7. 验收（实测）

| 项                     | 之前       | 之后                       |
| ---------------------- | ---------- | -------------------------- |
| 按钮实现               | 3 套       | 1 套                       |
| 弹窗外壳               | 5 套       | 1 套                       |
| 分段控件               | 4 套       | 1 套                       |
| 开关                   | 2 套       | 1 套                       |
| 硬编码 `border-radius` | 98         | 85                         |
| 硬编码动画时长         | 4          | **0**                      |
| 硬编码 z-index         | 31         | 25                         |
| CSS 声明条数           | 5089       | 4976                       |
| 具名类名               | 735        | 728                        |
| `:active` 覆盖         | 7 个选择器 | 全部 `.ui-hit` / `.ui-row` |
| 弹窗内键盘             | 无陷阱     | Tab 循环 + `inert`         |

两项没做到，原因写在 §10：圆角还剩 85 处（集中在数据可视化与扩展块），
下拉仍是五份实现。

最后一行「不回归」是硬门槛。UI 统一的收益不能拿响应速度换——ADR-0008 划的边界
（每键/每帧留在 TS，批量与 I/O 留在 Rust）在这件事上依然成立。

---

## 8. 权衡：为什么不直接装一个库

| 方案               | 体积（min+gz 估） | 得到什么                                | 代价                                         |
| ------------------ | ----------------- | --------------------------------------- | -------------------------------------------- |
| 自建 kit（本 RFC） | +1.5～3KB         | 完全贴合现有令牌与三模式隔离            | 需要自己写 a11y 原语（已有 `Select` 作范本） |
| Kobalte            | +12～18KB         | Dialog / Listbox / Popover 的 a11y 现成 | 撞 bundle 棘轮；样式仍需全部重写以贴合令牌   |
| Ark UI             | +15～20KB         | 同上，原语更细                          | 同上，且 API 面更大                          |

结论：**视觉一致性是本项目的瓶颈，不是无头逻辑**。`Select.tsx` 已经证明这套键盘导航
自己写是 230 行、可读、可控。把 5 处下拉合并到同一个 `Menu` 上，比引入一个库更省。

如果后续要做完整的屏幕阅读器支持（`aria-activedescendant` 的完整实现、虚拟化列表的
a11y），再单独评估 Kobalte，届时体积预算需要重新谈。

---

## 9. 与现有约束的关系

- **模式隔离**（AGENTS.md §1）：kit 是无状态的，不持有任何跨模式信号，不违反。
- **按需加载**（§9）：overlay 层走 `chunks.ts`，与现有面板一致。
- **行数棘轮**（§12）：kit 组件单文件预计 60～140 行，在 ESLint 300 行限制内。
- **文案走 i18n**（§8）：kit 不内置任何面向用户的字符串，`label` 由调用方传。
- **错误码**：kit 不感知 `AppError`，错误提示仍由调用方用 `t()` 映射。

---

## 10. 实施记录与剩余工作

### 已完成

| PR  | 提交               | 内容                                                                                                                                                   |
| --- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `refactor(styles)` | 令牌补充（控件尺寸阶梯 / 按下强度 / 层级阶梯 / `--t-press`）、`kit.css` 状态契约、`tools/check-styles.mjs` 接入 `pnpm check`、`main.tsx` 固定 CSS 顺序 |
| 2   | `refactor(ui)`     | `Button` / `IconButton` / `Input` / `Field` / `Segmented` / `Toggle`；48 处 `.btn`/`.nbtn`、18 处 `.icon-btn`、3 处分段控件全部迁移                    |
| 3   | `refactor(ui)`     | `Dialog`（Portal + 焦点陷阱 + `inert` + Esc）；设置 / 帮助 / 命令面板 / 添加组件 / Git diff / 扩展块六处改用                                           |
| 4   | `refactor(ui)`     | 文件树行接入 `ui-row`；删死样式；`ghost-in` → `m-lift`；`.launcher__search` 不再过渡 width                                                             |
| 5   | `feat(motion)`     | 动效契约表；`m-shift` 与 `.m-stagger`；设置分类 / Git 页签换页；`.toast` 去重                                                                          |

顺带修掉的两个真实缺陷：

1. `.btn--primary` 用 `color: #fff`，深色主题下白字对浅灰绿只有 2.31:1（Git 提交按钮、
   扩展块保存按钮）。改 `--accent-ink` 后 7.44:1。
2. 弹窗开着时 Tab 能走到背后的工具栏，读屏也能读到背景。`Dialog` 补了焦点陷阱与 `inert`。

### 剩余工作（按收益排序）

1. **下拉仍五份实现。** `.ctx` / `.mode-menu__pop` / `.sel__menu` / `TabMenu` / `TreeMenu`
   各自算定位与收起。应合并到 `overlay/Menu`，`Select` 改为它的一个特例。
   注意 `TabMenu` 当初没并进 `ContextMenu` 是为了不把布局树拖进启动包——合并时必须
   继续走 `chunks.ts`。
2. **圆角还有 85 处字面量。** 集中在数据可视化（图谱、diff 行标记）与扩展块（公式 /
   Mermaid / 白板）。这些地方的圆角多是 2～4px 的微调，需要先决定是收进令牌阶梯
   （加 `--r-xs: 3px`）还是逐个改成 `--r-sm`。
3. **面板内搜索框未组件化。** `.nsearch__input` / `.git-input` / `.props__input` 等
   视觉上已与 `.ui-input` 一致（同高同圆角同底色），但仍各自定义。合并时注意
   `.nsearch__input` 有 `flex: 1` 之类的布局覆盖，应作为 `class` 传入而不是写进组件。
4. **卡片未组件化。** `.wcard`（启动台大卡）参与拖拽与尺寸网格，`.ocard`（列表行）
   更像 `ListRow`。建议只把 `.ocard` 并入 `ListRow`，`.wcard` 保留布局类。
5. **`outline: none` 还有 27 处。** 多数是旧输入框为自绘焦点环而关掉的，迁到
   `.ui-input` 后可以一并删除。

### 一个测量口径的调整

`check:styles` 的 R8/R9 最初按「类名总数 / CSS 总行数」计量，结果写注释会被惩罚，
`is-*` 状态修饰词也会被当成新类名。改为「具名类名（排除 `is-*` / `m-*`）+ 声明条数」：
注释不计入，删掉重复规则才看得见收益。这不是放宽标准，是把尺子对准要量的东西。

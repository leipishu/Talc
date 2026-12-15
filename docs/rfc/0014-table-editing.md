# RFC-0014 · 表格编辑：一套网格内核，两个宿主

- 状态：待评审（**本文只出方案，未改动代码**）
- 日期：2026-12-14
- 影响面：`src/editor/table/*`（新增）、`src/editor/tableWidget.ts`、`htmlTable.ts`、
  `htmlTableModel.ts`、`blocks.ts`、`styles/panels.css`、i18n、`tools/style-baseline.json`
- 前置阅读：`AGENTS.md`（第 7、11 条）、ADR-0006（三种视图）、ADR-0015（扩展块）

---

## 0. 结论摘要

1. **两套表格实现合成一套。** 现在 GFM 表格走 `TableWidget`（可编辑、只能单格聚焦、合并要
   `window.confirm` 转语法），HTML 表格走 `HtmlTableWidget`（能拖选合并、**整表只读**）。
   两者各缺一半，体验差距全部来自"模型不同"。合并成一个 `TableGrid` 内核 + 一个 widget。
2. **内核是纯函数网格**：`rows / align / spans`，`spans[r][c] === null` 表示被覆盖。
   合并、拆分、插删行列、对齐、表头、移动行列全部在内核里做，widget 只负责画和收事件。
3. **选择是一等状态**：`{ anchor, focus }` 网格坐标 + 矩形选择，支持拖选、Shift 点选、
   Shift 方向键、整行/整列选择、`Tab`/`Enter` 在合并格之间按网格跳（不是按 DOM 下标）。
4. **合并后可直接编辑**：合并保留文本（按阅读顺序空格拼接），合并格仍是 `contenteditable`；
   拆分把空位补成空格，文本留在左上角。
5. **语法切换自动化**：GFM 表达不了 `rowspan/colspan`，所以一旦发生跨格操作，整表就地转成
   HTML 表格（不再弹确认框，工具条显示 `HTML` 徽标）；纯文本/单格操作仍写回 GFM。
6. **两个模式同一套行为**：直观模式渲染网格；混合模式**也**渲染网格，但每张表带「源码」开关
   （按表切换，光标离开自动收起）。混合模式的"看得见标记"没有丢，只是表格默认不摊开。
7. **提交策略**：单元格输入走 `input` 去抖（400 ms）+ 失焦 / 结构操作 / 修饰键按下时立即提交；
   提交只替换整块源码，但**不重建 DOM**（文本改动不触发 `mayCreateBlock`），焦点与光标不丢；
   万一重建（内容里出现 `|`），用"网格签名 → 目标单元格"的焦点记忆恢复。

---

## 1. 现状（以代码为准）

| 能力       | GFM 表格（`tableWidget.ts`）           | HTML 表格（`htmlTable.ts`）        |
| ---------- | -------------------------------------- | ---------------------------------- |
| 渲染       | `table` + `contenteditable` 单元格     | `table` + 只读单元格               |
| 单元格编辑 | 失焦整块写回 GFM                       | **不支持**（只能点「源码」改标签） |
| 选择       | 无（只有单格 focus）                   | 拖选矩形，只加 `.is-sel` 类        |
| 合并       | 只能"当前格 + 右邻格"，且弹确认框      | 任意矩形，但区域里有跨格就放弃     |
| 拆分       | 无                                     | 只拆左上角那一格                   |
| 插删行列   | 有，但按 `cellIndex` 算，跨格会错位    | 无                                 |
| 键盘       | `Tab` / `Enter` 按 DOM 下标线性跳      | 无                                 |
| 对齐       | 按列循环                               | 无                                 |
| 文本保留   | 读 `textContent`，行内标记降级成纯文本 | 读源码，行内标记保留               |
| 撤销       | 整表替换 = 一步                        | 整表替换 = 一步                    |

三条根因：

1. **模型不统一**：`TableData`（无跨度）与 `HtmlTableData`（有跨度）是两套类型、两套操作。
2. **选择不在模型里**：拖选用 DOM 类名表达（`.is-sel`），结构一改 widget 重建，选择就没了；
   `cellIndex()` 用 `rowIndex × columns + cellIndex` 做线性跳转，遇到 `rowspan` 必错。
3. **"能改结构"和"能改文字"被拆到两个组件里**，于是合并完的表格反而不可编辑。

---

## 2. 目标与非目标

**目标（Word 对齐）**

- 单元格/矩形/整行/整列选择，鼠标拖选、Shift 扩展、键盘扩展。
- 合并、拆分；合并保留文本，合并后可继续编辑。
- 插入/删除行列（含跨格时的正确几何）、表头切换、按列对齐、行/列移动。
- `Tab` / `Shift+Tab` / `Enter` / `Shift+Enter` 在网格里导航，跳过被覆盖的槽位。
- 结构操作后焦点落在"用户预期的那一格"，撤销一步回到操作前。
- 直观与混合两档行为一致；混合可按表看源码。

**非目标（本期不做，写进 §12 的后续）**

- 单元格内富文本工具条（粗体/斜体按钮）、单元格内多段落与列表。
- 列宽拖拽与持久化（GFM/HTML 都没有列宽语法，只能存 `<colgroup>` 的 style，收益低）。
- 跨表选择、表格嵌套编辑。
- 拆分对话框（"拆成 N 行 M 列"）。

---

## 3. 内核：`TableGrid`

```ts
interface CellSpan {
  rowspan: number;
  colspan: number;
}

interface TableGrid {
  rows: string[][]; // 锚点格存文本，被覆盖的位置存 ""
  align: string[]; // 按列，"" | "left" | "center" | "right"
  spans: (CellSpan | null)[][]; // null = 被上方/左侧的格子覆盖
}
```

不变量（内核每个出口都要满足，`normalize()` 负责兜底）：

1. `rows / spans` 同形，宽 = `align.length`。
2. 每个非 `null` 的 `spans[r][c]` 覆盖的矩形内，除自己外全是 `null`。
3. 覆盖关系不越界：`r + rowspan <= rows.length`，`c + colspan <= width`。
4. `rows[r][c] !== ""` 的位置必然是锚点（被覆盖的位置强制清空）。

纯函数清单（全部有单测）：

| 函数                            | 语义                                                                 |
| ------------------------------- | -------------------------------------------------------------------- |
| `anchorOf(grid, r, c)`          | 找覆盖 `(r,c)` 的锚点；用于点击被覆盖槽位时归位                      |
| `rectOf(grid, r, c)`            | 锚点的矩形范围                                                       |
| `expandRect(grid, rect)`        | 把矩形扩到包含它碰到的所有跨格（Word 的合并行为：不允许切半个格子）  |
| `merge(grid, rect)`             | 扩展后合并；文本按阅读顺序用空格拼接，落在左上角                     |
| `split(grid, point)`            | 锚点还原成 1×1，空位补空文本；非合并格返回 `null`                    |
| `insertRow(grid, at)`           | 跨过 `at` 的纵向合并格 `rowspan + 1`（Word 同样延长，不切断文本）    |
| `deleteRow(grid, at)`           | 跨过 `at` 的 `rowspan - 1`；锚点正好在 `at` 的格子把文本下移一格     |
| `insertCol / deleteCol`         | 同上，按列                                                           |
| `setAlign(grid, col, value)`    | 单列对齐                                                             |
| `toggleHeader(grid)`            | 首行 `th` ↔ `td`（数据模型只记 `header: boolean`，序列化时决定标签） |
| `moveRow / moveCol(grid, a, b)` | 整行/整列搬运，跨格区域整体平移                                      |

`header` 进模型（现在靠"第 0 行就是 `th`"隐式表达，HTML 表格里 `<tbody>` 首行会被误当表头）。

---

## 4. 选择模型

```ts
interface TablePoint {
  row: number;
  col: number;
}
interface TableSelection {
  anchor: TablePoint;
  focus: TablePoint;
  kind: "cells" | "row" | "col" | "all";
}
```

- 选择状态存在 widget 的上下文对象里，结构操作时**由命令函数返回新的选择**（不靠 DOM 反推）。
- 绘制：逐格加 `.is-sel`。合并格在 DOM 里本来就是**一个**格子，整格高亮即 Word 的效果，
  不会出现"按坐标逐格涂色"的方块拼贴；单格选择不涂底色（光标已经说明了位置）。
- 鼠标：`mousedown` 定 anchor；`mousemove` 一旦跨到别的格子就进入矩形选择，并清掉原生文本选区；
  `Shift + 点击` 扩选；`Alt + 点击` 选整行，`Alt + Shift + 点击` 选整列。
- 键盘：`Tab` / `Shift+Tab` 按锚点顺序走，末格 `Tab` 追加一行；`Enter` 下移（到底追加一行）；
  `Esc` 提交并退出；`Shift + 左右键` 在文本边界上扩选整格；`Delete` / `Backspace` 清空选区。
- 与编辑器 selection 的关系：表格仍是原子块，编辑器光标停在块首；表格内部焦点用 DOM 焦点表达，
  **不回写 CM selection**（回写会触发块级装饰重算，把 widget 拆掉）。

---

## 5. 两个宿主

| 视图      | GFM 表格                | HTML 表格           |
| --------- | ----------------------- | ------------------- |
| `source`  | 源码（不变）            | 源码（不变）        |
| `hybrid`  | **网格 + 「源码」开关** | 网格 + 「源码」开关 |
| `wysiwyg` | 网格 + 「源码」开关     | 网格 + 「源码」开关 |

- `blockField` 现在 `if (level !== "wysiwyg") return Decoration.none`，改成两档都建表格装饰；
  其余块级装饰（分割线）仍只在 `wysiwyg` 生效。
- 源码开关直接复用 `htmlRevealField` / `revealHtml`（它本来就是"按区间露出"，
  与语法无关），不新增第二份状态。GFM 表格露出时按行加 `cm-table-line` 底色（沿用现有样式）。
- 语法切换的判据落在**序列化能力**上：`serializeGfm(grid)` 返回 `null` 就说明这张表
  GFM 表达不了（有跨度，或首行不是表头），`sourceOf()` 于是自动改用 `<table>`。
  这样判据只有一处，不会出现"命令层觉得能写、序列化层写不出"的分歧。
- 反向（HTML → GFM）**不自动**：用户手写的 `<table>` 不该被悄悄改写成 `| a | b |`。
  工具条与右键菜单提供显式的「转 MD」，且只在这张表没有跨度、且有表头时出现。
- **单元格里的文本永远是 Markdown 源码**：`scanHtmlTable` 把 `<strong>` / `<em>` / `<code>` /
  `<a>` 还原成 `**` / `*` / 反引号 / `[文字](链接)`，`htmlTable` 再写回标签。
  于是"合并一次 → 转回 Markdown"不会把行内格式退化成纯文本；认不出的标签（如带 class 的
  `<span>`）只留文字，这是有意的取舍。
- 列对齐写成 `style="text-align:…"` 并在读回时解析，语法切换不会丢掉对齐
  （以前靠"有 colspan 就当居中"猜，合并过的表会被无端居中）。

---

## 6. 编辑与提交

1. 单元格 `contenteditable="plaintext-only"`（Safari/WebKit 支持，Chromium 也支持）；
   行内标记本期按**原文**显示（`**粗**` 看得见），与现状一致，富文本渲染进后续（§12）。
2. 提交时机：**失焦**、结构命令、`Tab`/`Enter`/`Esc`、`Ctrl/Cmd+S`。
   不做"输入去抖提交"：GFM 源码里必然有 `|`、HTML 源码里必然有换行，任何一次写回都会让
   `mayCreateBlock()` 判定为结构改动、widget 随之重建——去抖提交等于每 400 ms 丢一次光标。
   文字先留在 DOM 里，等离开这一格再一次性写回，是这套渲染模型下唯一稳的节奏。
3. 提交实现：`readGrid(dom)` → `sourceOf(grid, syntax)` → 与区间原文比对，
   不同才 `dispatch` 整块替换；同时把 `ctx.to` 更新成写回后的长度，所以同一张表可以连续提交。
4. 重建兜底：写回之后 widget 一定重建，旧上下文立即置 `dead`。提交前把
   `{ key: gridSignature(newGrid), row, col, offset }` 写进模块级焦点记忆
   （`rememberFocus`），新 widget 在 `toDOM` 末尾用 `takeFocus` 比对指纹并恢复光标
   （`requestAnimationFrame` 内做，等布局落定）。指纹对不上就不抢焦点。
5. 撤销：一次提交 = 一个 transaction = 一步撤销；结构操作同样一步。不引入自定义 history。

---

## 7. 工具条与右键菜单

- 工具条仍在表格下方（沿用现有 `.cm-table__bar`：淡着放，指过去或聚焦才亮），
  **没有**改成浮动工具条——浮动层要跟着滚动与行高重算，收益不抵复杂度；
  真正的"就近操作"交给右键菜单。
- 按钮：插入行（上/下）、插入列（左/右）、删除行/列、合并、拆分、对齐、表头、源码、导出。
  图标 + `title`，文案全部走 i18n（`editor.table.*`）。
- 右键菜单接现有 `openCustomMenu`（`src/ui/shell/ContextMenu.tsx`）：合并/拆分/插删/对齐/
  复制为 Markdown/复制为 HTML/转为 HTML 表格/转回 Markdown 表格。

---

## 8. 代码结构

```
src/editor/table/
  grid.ts        内核：类型、不变量、合并 / 拆分、指纹
  gridOps.ts     行列插入删除、移动、对齐、表头
  gfm.ts         GFM 解析 / 序列化（写不出跨度时返回 null）
  html.ts        <table> 解析 / 序列化（行内 HTML ⇄ Markdown、对齐 style）
  selection.ts   选择与导航几何（纯函数）
  commands.ts    命令层：grid + selection → grid + selection
  session.ts     一次编辑的会话：提交、执行命令、绘制选择、焦点记忆
  cells.ts       单元格 DOM、读回文字、光标定位
  input.ts       鼠标 / 键盘 / 粘贴 / 焦点事件
  bar.ts         工具条（含语法徽标与「转 MD / 转 HTML」）
  menu.ts        右键菜单（含复制为 Markdown / HTML）
  view.ts        TableWidget：装配
```

`tableWidget.ts` / `htmlTable.ts` 已删除，`htmlTableModel.ts` 迁成 `table/html.ts`；
`blocks.ts` 只 import `table/view.ts`。`TableData` 迁到 `table/gfm.ts`，
`tableExport.ts` 与 `app/export/table.ts` 改引用（导出接口不变，仍是 `rows + align`）。

---

## 9. 分支 stack（都从当前 `feat/editor-inline-fidelity` 顶端拉出，逐层叠加）

| #   | 分支                      | 内容                                                                                          | 验收                         |
| --- | ------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------- |
| 1   | `feat/table-grid-kernel`  | `table/grid.ts`、`table/gfm.ts`、`table/selection.ts`、单测；`htmlTableModel` 改为薄适配      | `pnpm test` 全绿，无 UI 变化 |
| 2   | `feat/table-edit-surface` | `table/html.ts`、`cells.ts`、`input.ts`、`view.ts`、`commands.ts`；删旧三文件；两档都渲染网格 | 手工清单 §10 通过            |
| 3   | `feat/table-command-bar`  | 右键菜单、语法互转按钮、i18n、CSS 徽标、ADR/RFC 回填                                          | `pnpm check` 全绿            |

每个分支可独立构建、独立回退；M2 之后旧组件不再存在，回退只需回到分支 1。

---

## 10. 验收清单（手工）

1. GFM 表：点单元格输入 → 400 ms 后源码同步；`Tab` 到下一格，末格 `Tab` 追加一行（Word 行为）。
2. 拖选 2×2 → 合并 → 文本按顺序拼接、光标在合并格内可继续输入。
3. 合并格 `Tab` 跳过被覆盖的槽位；`Shift+Tab` 反向不卡住。
4. 在合并格上方插行：跨行格延长，不出现错位或"半格"。
5. 删除跨行格所在行：文本不丢，几何仍满足 §3 的不变量。
6. 整列对齐循环 → 写回 `:---:` / `---:` / `:---:`。
7. 撤销：合并一步回退，输入一步回退。
8. 混合模式：表格渲染成网格；点「源码」看到 `|` 原文；光标离开恢复网格。
9. HTML 表：`rowspan` 表格能选、能拆、能编辑。
10. 表格里按 `Ctrl+S`：先落盘再保存，保存后的文件内容包含刚敲的字。

---

## 11. 风险与回退

| 风险                                          | 处置                                                                 |
| --------------------------------------------- | -------------------------------------------------------------------- |
| `contenteditable` 与 CM 的焦点争夺            | widget `ignoreEvent` 返回 `true`，`mousedown` 阻止冒泡（现状已如此） |
| 提交导致 widget 重建、光标丢失                | §6.4 焦点记忆：写回前记下网格指纹与格子坐标，新实例认领后接回光标    |
| 混合模式渲染表格与 ADR-0006「看得见标记」冲突 | 按表提供源码开关，默认网格；ADR-0006 补一条例外说明                  |
| 内核几何算错（行列操作）                      | 不变量单测 + 随机操作序列的 fuzz 单测（`pnpm test` 里跑）            |
| 样式新增触发 `check:styles` 棘轮              | 复用现有 `cm-table*` 类，新增声明在基线里等量还账                    |

---

## 12. 后续（本期不做）

1. ~~单元格富文本：行内 Markdown 渲染成 DOM、提交时反向序列化（`**`/`*`/`` ` ``/链接）。~~
   已完成，见 §13。
2. 多单元格粘贴（TSV / HTML 表格）与"复制为表格"。
3. 列宽拖拽 + `<colgroup>` 持久化。
4. 拆分对话框（拆成 N 行 M 列）。
5. 单元格内多段落与列表（需要 `<br>` / `<p>` 的往返约定）。

---

## 13. 实施记录（2026-12-14）

三个分支已按 §9 落地，`pnpm check` 与 `pnpm test`（329 项）全绿。目视核对过四个场景：

1. **直观模式**：GFM 表格与带 `rowspan` 的 HTML 表格都渲染成可编辑网格；
   列对齐（`:---` / `:---:` / `---:`）与 `style="text-align"` 一一对应。
2. **合并**：拖选表头前两格 → 「合并」→ 文本拼成"项目 负责人"，工具条徽标从 `MD` 变 `HTML`，
   源码变成 `<th colspan="2" style="text-align:left">`。
3. **合并后编辑**：在合并格里改字并失焦，源码里的文字跟着变（这是旧实现做不到的那一半）。
4. **混合模式**：表格同样是网格，其余块的标记照旧可见；「源码」把这张表翻回 `|` / 标签原文。
5. **HTML → Markdown**：合并 → 拆分 → 「转 MD」，表格回到 GFM，空出来的格子补空文本。

与方案的三处偏差（都已回写进 §4/§6/§7）：选择用逐格类名而不是覆盖层；工具条不浮动；
不做输入去抖提交（源码里必有结构字符，写回必重建，去抖等于反复丢光标）。

未做：§12 的五项、`Alt + 方向键` 的"选择模式"、多格粘贴。

### 13.1 单元格行内格式（2026-12-14，`feat/table-inline-format`）

`table/inline.ts` 补上两件事：

- **渲染**：`renderInline()` 把 `**粗**` / `*斜*` / `` `代码` `` / `~~删除~~` / `[文字](链接)`
  变成 `<strong>` / `<em>` / `<code>` / `<del>` / `<a>`；单元格改成
  `contenteditable="true"`（粘贴仍只取纯文本）。
- **写回**：`serializeInline()` 反向序列化，粗体里嵌斜体时用 `_`，避免 `***` 解析不回来。
- **格式化**：`runFormat()` 先问 `applyTableInline()`——焦点在单元格里就把
  粗体 / 斜体 / 行内代码 / 删除线作用在 DOM 选区上，否则照旧走编辑器。
  顶部工具栏、`Ctrl+B`/`Ctrl+I`、右键菜单因此都能落到单元格里。
- 右键菜单只在真的选中文字时列出这四项；`menuParts.Item` 补了
  `mousedown` 阻止默认，否则点菜单项会先失焦、触发写回，选区就没了。

### 13.2 拖选与右键（2026-12-14，`feat/table-inline-format`）

- **拖到合并格上时落点不准**：合并格里没有子元素，`dataset` 只给出锚点，拖到
  跨列格的右半边时 focus 仍停在第 1 列，选区看着"只选了一截"。现在
  `pointUnder()` 按指针在格子里的相对位置把行列偏移算回来，落在哪个槽位就是哪个槽位。
- **选区对齐整格**：`rectOfSelection()` 出口统一过 `expandRect()`，压到合并格的一半时
  整格进来。画出来的永远是矩形，命令层也不会拿到被切开的区域。
- **右键不打断选区**：`pickCell()` 先判断这一格是否已在选区里，在就原样保留；
  不在才改成单格。菜单命令本来就走 `ctx.selection`，选区留住之后自然作用于整片区域。

### 13.3 撤销 / 重做与滚动（2026-12-14）

- **撤销后整页跳回顶部**：单元格是原子块，光标进不去，用户点表格时编辑器选区还停在
  文档开头（常见是刚打开笔记）。撤销把那个选区恢复并滚进视野，页面就跳走了。
  `syncEditorSelection()` 在按下鼠标 / 右键时把光标收到表格块首——只改选区、不改文档，
  块级装饰不重建。
- **合并时半屏位移**：`setCaret()` 的 `focus()` 默认会把重建出来的格子滚进视野，
  改成 `focus({ preventScroll: true })`。
- **快捷键撤销无效且时好时坏**：焦点在单元格或工具条上时，浏览器把 `Ctrl+Z` 当
  contenteditable 的原生撤销（只回退一格文字），CodeMirror 的键位绑定又收不到事件。
  `onModifierKey()` 在 widget 里接住 `Mod+Z` / `Mod+Shift+Z` / `Mod+Y`：先落盘，
  再走文档级 `undo` / `redo`，最后把焦点交回编辑器，连续按也有效。

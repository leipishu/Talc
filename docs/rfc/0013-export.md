# RFC-0013 · 导出：一份 IR，四个后端

- 状态：待评审（**本文只出方案，未改动代码**）
- 日期：2026-12-13
- 影响面：新增 crate `talc-converter`、`src-tauri/src/commands/export.rs`、`src/ipc/export.ts` + bindings；
  三个模式的标签菜单 / 文件树菜单、顶栏、表格工具条；i18n；`tools/line-budget.json`
- 前置阅读：`AGENTS.md`（第 2、3、6 条）、ADR-0002（Markdown 管线）、ADR-0008（Rust 边界）

---

## 0. 结论摘要

1. **导出的执行体全部在 Rust**，新增 crate `talc-converter`。一次 IPC、一次往返、同步返回
   `ExportReport`，不产生第二条"前端拼 HTML 再交给后端写盘"的路径。
2. **一份文档 IR，三个渲染后端（docx / pdf / html）+ 一个直出后端（md）+ 一个表格后端（xlsx）**。
   不允许四条各自解析 Markdown 的管线——那样 callout、表格、公式的保真会各偏一档。
3. 保真取决于三件事，必须先在 M0 验证：
   - Word 里的 **callout 用「1×1 表格 + 左色条 + 底色」** 画，不用段落边框（跨页会被切断）；
   - **mermaid / canvas 由前端预渲染成 SVG** 交给 Rust。Rust 没有 mermaid 引擎，这是唯一可行路径；
   - **数学公式：PDF 用 Typst 原生数学（真矢量、真文本），DOCX v1 用位图，v2 再上 OMML**。
4. **PDF 用 Typst 作为库内嵌编译**，产物是真文本（可选中、可编辑）、公式是矢量、表格与分页由排版
   引擎负责。代价是二进制体积约 +10–16 MB 与 MSRV 抬高，见 §7。
5. **xlsx 走独立命令 `export_table`**，输入直接是表格 widget 已有的 `rows + align`，不经过 Markdown
   解析，天然零损耗；入口只放在表格工具条，不进通用弹窗。
6. **"毫秒级"成立，但要划清边界**：md/html/xlsx 个位数毫秒；docx 十毫秒级；PDF 首次调用需预热
   （字体扫描），预热后 20–60 ms。图表的 JS 渲染是唯一不可控项，命中缓存时为 0。

---

## 1. 现状（以代码为准）

| 能力                  | 现状                                                                           | 位置                                                     |
| --------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------- |
| 博客/简单模式标签菜单 | `TabMenuItem[]`，已支持 `disabled` / `danger` / `on`                           | `src/ui/shell/TabStrip.tsx:226`、`TabMenu.tsx`           |
| 笔记标签菜单          | 同一套 `TabMenu`，另一处构造条目                                               | `src/notes/layout/Leaf.tsx:116`                          |
| 博客侧栏文件菜单      | 全局 `ContextMenu` 的 `FileMenu`：重命名 / 复制路径 / 复制链接 / 删除          | `src/ui/shell/ContextMenu.tsx:33`                        |
| 笔记侧栏文件菜单      | `TreeMenu` + `menuItems(target, actions)`；**`MenuItem` 没有 `disabled` 字段** | `src/notes/explorer/TreeMenu.tsx`、`FileExplorer.tsx:78` |
| 顶栏                  | `NewButton` 紧跟 `RootSwitch`，右侧是视图切换与主题                            | `src/ui/shell/TitleBar.tsx:82`                           |
| 表格工具条            | `buildBar()` 用 `document.createElement` 拼按钮（+行/+列/−行/−列/对齐）        | `src/editor/tableWidget.ts:111`                          |
| Rust 渲染             | `talc-md::render` 只到 HTML，**不认识 callout / math / mermaid / wikilink**    | `crates/talc-md/src/render.rs`                           |
| 前端渲染              | `markdown-it` 完整方言（callout、math/mermaid/canvas 占位、wikilink、hljs）    | `src/preview/markdown.ts`、`src/ext/markdownRules.ts`    |
| 扩展块真渲染          | 占位 → KaTeX / mermaid / sceneSvg，DOM 挂载后补渲染                            | `src/ext/hydrate.ts`、`mermaid.ts`、`sceneSvg.ts`        |
| 按需加载              | `Async(key, loader)` + `chunks.ts` 单一键表                                    | `src/app/async.tsx`、`chunks.ts`                         |

两条直接结论：

1. **Rust 侧没有可复用的结构化管线**，只有 HTML 字符串。IR 解析必须新写；但 front-matter 拆分
   （`talc_md::split`）与 `pulldown-cmark` 0.13（已在 `Cargo.lock`）可以直接复用。
2. **主入口（`shellRuntime`）不能 import 笔记会话**（见 `TabMenu.tsx` 顶部注释）。导出弹窗必须走
   `chunks.ts` 的 `Async`，否则整块导出 UI 会进启动包。

---

## 2. 需求矩阵

### 2.1 入口

| #   | 入口                            | 启用条件                           | 导出对象                  | 行为                      |
| --- | ------------------------------- | ---------------------------------- | ------------------------- | ------------------------- |
| 1   | 标签右键菜单（三模式）          | 该标签 `path != null` 且非虚拟标签 | 该标签的**编辑器缓冲**    | 打开弹窗                  |
| 2   | 侧栏文件右键菜单（博客 / 笔记） | 该文件已在某个标签中打开           | 该标签缓冲                | 打开弹窗                  |
| 3   | 顶栏 `NewButton` 右侧图标按钮   | 当前焦点栏有打开的文件             | 焦点栏当前标签            | 打开弹窗                  |
| 4   | 表格工具条「导出」符号          | 总是可用（表格已渲染即有数据）     | 当前表格的 `rows + align` | **直接导出 xlsx**，不弹窗 |
| 5   | 快捷键 `Ctrl/Cmd + Shift + E`   | 同 3                               | 同 3                      | 同 3                      |

**统一口径：只导出已打开文件的内存缓冲，不读磁盘。** 理由有三：编辑器里未保存的改动必须能导出；
"导出的是磁盘旧版"是极难排查的 bug；只保留一条数据通路。因此侧栏菜单对**未打开**的文件灰显，
tooltip 写明"先打开该文件"（见 §12 决策 1）。

按钮灰态实现：`TabMenu` 已有 `disabled`；`IconButton` 已有 `disabled`；只有
`TreeMenu.MenuItem` 缺 `disabled?: boolean`（约 3 行）。

### 2.2 格式

| 格式   | 后端        | 是否进通用弹窗 | 说明                                                |
| ------ | ----------- | -------------- | --------------------------------------------------- |
| `md`   | 直出        | 是             | 可选剥离 front-matter / 换行归一（LF）              |
| `html` | `emit/html` | 是             | 单文件自包含（内联 CSS、内联 SVG、图片可选 base64） |
| `docx` | `emit/docx` | 是             | OOXML，Heading 样式可被 Word 大纲与 TOC 识别        |
| `pdf`  | `emit/pdf`  | 是             | Typst 编译，真文本、矢量公式                        |
| `xlsx` | `emit/xlsx` | **否**         | 仅表格工具条，输入是表格数据而非文档                |

---

## 3. 架构

### 3.1 数据流

```
编辑器缓冲 text ─┐
文件绝对路径 path ├─→ IPC export_document ─→ talc-converter
库根 root        │                             ├─ parse: pulldown-cmark 事件 → IR
预渲染资产 assets ┘                             ├─ emit:  IR → bytes（按 format 分派）
                                               └─ 写盘 → ExportReport { path, bytes, ms, warnings }
```

`assets` 是前端预渲染结果的通道：`Vec<RenderedAsset { key, kind: Svg | Html, data }>`，`key` 为
`blake3(kind + source)` 的前 16 位。目前承载三类内容：

- **mermaid**：`mermaid.render()` 的 SVG 字符串（必须 `htmlLabels: false`）；
- **canvas/白板**：`sceneSvg(scene, { interactive: false })`，本身就是纯 SVG；
- **数学（仅 html 后端需要）**：KaTeX 已渲染的 HTML 片段。

Rust 侧只做"按 key 取用"，不理解这些格式。缺失时的降级见 §8。

### 3.2 为什么是 IR，而不是「HTML → docx」

- **语义在 HTML 里已经丢了。** callout 在 HTML 里是 `blockquote.callout` + `p`，还原成"框"只能靠
  猜 CSS 类名；表格的列宽、代码块的语言、公式的 TeX 源码全都不在 DOM 里。
- **三个后端必须看起来是同一篇。** 样式令牌（颜色、字号、行距、圆角、色条宽度）只在 `theme.rs`
  定义一次，docx / pdf / html 各自读取，才不会出现"Word 里是蓝色、PDF 里是灰色"。
- **IR 是后续复用的地基**：复制为富文本、导出为图片、发布到站点都可以挂在同一份 IR 上。

### 3.3 模块划分（含行数预算，全部 ≤ 400 行/文件）

```
crates/talc-converter/src/
  lib.rs                 公开 API、ExportFormat / ExportOptions / ExportReport
  ir.rs                  Block / Inline / Align / CalloutKind / ExtKind
  parse/mod.rs           入口：text → Document（front-matter 拆分 + 事件驱动建树）
  parse/inline.rs        强调 / 行内代码 / 链接 / 图片 / wikilink / 脚注引用 / 换行
  parse/block.rs         标题 / 段落 / 列表 / 引用 / 代码块 / 表格 / 分隔线
  parse/callout.rs       `> [!TIP]` 识别、标题抽取、嵌套引用
  parse/ext.rs           math / mermaid / canvas 围栏 → Ext 节点（挂 assets）
  assets.rs              图片解析（相对路径 / data: / asset://）、尺寸探测、SVG→PNG
  theme.rs               样式令牌（三后端共用）
  fonts.rs               CJK 字体发现与嵌入（Typst FontBook / resvg fontdb）
  emit/md.rs
  emit/html.rs
  emit/docx/mod.rs       文档骨架、页面设置、页眉页脚、TOC
  emit/docx/blocks.rs    段落 / 列表 / 表格 / 代码块
  emit/docx/callout.rs   1×1 表格画框
  emit/docx/media.rs     图片、公式位图
  emit/pdf/mod.rs        Typst World 实现与编译
  emit/pdf/markup.rs     IR → Typst 标记
  emit/pdf/math.rs       TeX → Typst 数学
  emit/xlsx.rs           表格专用
```

`tools/line-budget.json` 的白名单只加真正需要豁免的文件；拆文件用纯移动 + `mod` 重导出。

---

## 4. IPC 契约

Rust 是唯一事实源：结构体加 `#[derive(Serialize, TS)]` 与
`#[ts(export, export_to = "../../../../src/ipc/bindings/")]`，跑 `pnpm gen:bindings`。

```rust
pub enum ExportFormat { Md, Html, Docx, Pdf }

pub struct ExportRequest {
    pub path: String,            // 源文件绝对路径：默认输出名 + 相对图片解析
    pub root: Option<String>,    // 库根：wikilink 与站内资源
    pub text: String,            // 编辑器缓冲（含未保存改动）
    pub format: ExportFormat,
    pub options: ExportOptions,
    pub assets: Vec<RenderedAsset>,
}

pub struct ExportOptions {
    pub target: Option<String>,      // None → 同目录同名、换扩展名
    pub include_front_matter: bool,
    pub theme: ExportTheme,          // Light | Dark | Print
    pub paper: Paper,                // A4 | Letter
    pub margin_mm: f32,
    pub toc: bool,
    pub page_numbers: bool,
    pub embed_images: bool,          // 仅 html：base64 内嵌
    pub math_mode: MathMode,         // Katex | Mathml（仅 html）
    pub scale: f32,                  // 正文缩放 0.9–1.2
}

pub struct ExportReport {
    pub path: String,
    pub bytes: u64,
    pub elapsed_ms: u64,
    pub warnings: Vec<ExportWarning>,  // { code, detail }
}

pub struct TableExportRequest {
    pub path: Option<String>,        // 源笔记路径（仅用于默认文件名）
    pub rows: Vec<Vec<String>>,
    pub align: Vec<String>,          // "" | left | center | right
    pub header: bool,                // 首行是否表头
    pub target: Option<String>,
}
```

命令（`src-tauri/src/commands/export.rs`，只做路径规范化与转发）：

- `export_document(request: ExportRequest) -> Result<ExportReport>`
- `export_table(request: TableExportRequest) -> Result<ExportReport>`

在 `lib.rs` 的 `generate_handler!` 里注册两条。

**错误码**（`talc_core::codes`，新增后跑 `pnpm gen:codes`，并补 `errors.*` 文案）：

- `export.failed` — 转换失败（含排版引擎报错）
- `export.unsupported` — 该格式不支持请求的选项组合
- 写盘失败复用 `file.unwritable`，路径越界复用 `path.outside`

前端 `src/ipc/export.ts`：每个函数首行 `requireDesktop()`，类型从 bindings `export type` 再导出。

---

## 5. 保真实现逐项

这是本 RFC 的核心。每一行都对应一个必须通过的人工核对项（§9.3）。

| 特性                  | DOCX                                   | PDF（Typst）                              | HTML                 |
| --------------------- | -------------------------------------- | ----------------------------------------- | -------------------- |
| 标题 H1–H6            | 内置 `Heading1..6` 样式 + 大纲级别     | `#heading(level:)` + 自定义 show 规则     | `h1..h6`             |
| 粗/斜/删除线/行内代码 | run 属性；行内代码 = 等宽 + 浅底       | `strong/emph/strike/raw`                  | 原生标签             |
| Callout               | 1×1 表格：底色 12% + 左 3pt 色条       | `block(fill, stroke: (left:))`            | `blockquote.callout` |
| 表格                  | 单元格段落对齐 + 表头底色 + 0.5pt 边框 | `#table` + `table.header`（跨页重复表头） | `<table>`            |
| 代码块                | 1×1 表格 + Consolas 9pt + 保留空格     | `#raw(block: true)`                       | `<pre><code>`        |
| Mermaid               | SVG → PNG @2x                          | 直接嵌 SVG（矢量）                        | 内联 SVG             |
| 白板/Canvas           | 同上                                   | 同上                                      | 内联 SVG             |
| 公式（块）            | 位图 @300dpi（v2 换 OMML）             | 原生 `$...$`（矢量 + 真文本）             | KaTeX HTML / MathML  |
| 公式（行内）          | 同上，行内嵌                           | 同上，行内                                | 同上                 |
| 图片                  | PNG/JPEG 直嵌；webp/gif 转 PNG         | png/jpg/svg                               | base64 或相对路径    |
| 任务列表              | `☑ / ☐` + 悬挂缩进                     | `sym.filled.square` 系列                  | `<input disabled>`   |
| 脚注                  | `Footnote` / `Footnotes`               | `#footnote`                               | `<sup>` + 文末列表   |
| 目录                  | `TableOfContents`（域，需 Word 更新）  | `outline` + 可选目录页                    | 生成锚点列表         |
| 页码/页眉             | `Header` / `Footer`                    | `set page(numbering:)`                    | `@page` 边距盒       |

### 5.1 Callout（重点）

类型 → 颜色沿用 `src/styles/panels.css` 的令牌：note→`--accent-blue`、tip→`--accent-green`、
important→`--accent-violet`、warning→`--accent-amber`、caution→`--danger`。标题文案复用
`callout.*` 键（`src/editor/callout.ts` 已有映射）。

- **Word**：`Table` 1 行 1 列，`TableCell` 加 `Shading`（类型色 12% 混白）、
  `TableCellBorders` 仅左边 3pt 实色、其余无边框、`TableCellMargins` 上下 120 twips / 左右 200 twips。
  单元格内首段是「● 提示」（粗体 + 类型色），其后是正文块。**不用段落边框**：跨页时段落边框会被
  切成两截，表格行可以自然跨页。
- **图标不用 emoji**：Word 与 PDF 的字体链不一致会掉字或变成方框，统一用几何字形
  （note `●`、tip `◆`、important `■`、warning `▲`、caution `✕`）+ 文字标签。
- **PDF**：`#block(fill: rgb(...), stroke: (left: 3pt + rgb(...)), inset: (x: 12pt, y: 10pt),
radius: 4pt)[...]`。
- **HTML**：复用预览的 `.callout` 类名，样式独立内联（不引 `panels.css`，那份依赖应用令牌）。

### 5.2 表格

- 列宽：按单元格字符宽度估算（CJK 记 2、ASCII 记 1），最小 15 mm，总和归一到版心宽度；单列
  超过 40% 版心时压缩其它列。
- 表头：加粗 + 底色（`--bg-inset` 的浅色等价物）+ 首行重复（PDF `table.header`；Word 设
  `tblHeader`）。
- 对齐：GFM 的 `:---:` / `---:` / `---` 映射到单元格段落对齐与 Typst `align`。

### 5.3 Mermaid / Canvas

- 前端调 `mermaid.render` 时必须 `htmlLabels: false`：默认的 `foreignObject` 在 resvg 与 Typst 里
  都渲染不出来，产物会是空白框。
- 导出前做一次自检：SVG 里出现 `<foreignObject` 或 `<script` 就直接降级（§8 第 4 条）。
- 尺寸：`viewBox` 宽度映射到版心宽度上限（默认 100%），高度按比例；PDF 保留矢量。
- Canvas 用 `sceneSvg(scene, { interactive: false })`：去掉选中轮廓、缩放手柄与图元编号。

### 5.4 数学

- **PDF**：Typst 原生数学。TeX → Typst 的转换覆盖常用构造：
  `\frac{a}{b}`→`frac(a, b)`、`\sqrt[n]{x}`→`root(n, x)`、`a^{b}_{c}`→`a^b_c`、
  `\sum_{i=1}^{n}`→`sum_(i=1)^n`、`\int`→`integral`、`\alpha` 等同名、`\mathbf`→`bold()`、
  `\begin{pmatrix}`→`mat()`、`\text{}`→`"..."`。未知命令降级为直立文本并在 `warnings` 里逐条报告。
  这一项必须配语料测试（拿 `docs/` 与 `test/` 里所有公式跑一遍）。
- **DOCX v1**：位图。用同一份 Typst 数学渲染成 SVG，再经 resvg 转 PNG @300 dpi，作为居中段落嵌入。
  视觉保真足够，代价是公式不可编辑。
- **DOCX v2（backlog）**：自写 TeX → OMML（约 600 行，覆盖同一子集），让 Word 里公式可编辑。
- **HTML**：默认内联 KaTeX 的 HTML + `katex.min.css`，字体按文档实际用到的字形子集内嵌
  （估 200–400 KB）；提供「轻量」选项改用 MathML（零字体、零 JS，Chrome 109+ 原生支持）。

### 5.5 其它

- **front-matter**：默认不进正文；可选「作为文档标题/属性表输出」。
- **wikilink `[[note]]`**：输出为纯文本（HTML 可选相对链接）。**不递归展开** `![[note]]`。
- **深色主题只作用于 HTML**。DOCX / PDF 固定打印主题（白底黑字），否则打印出来是黑纸——
  这一点要在弹窗里写明，不能让它看起来像个 bug。
- **`md` 导出**：原样输出（可剥离 front-matter），换行归一为 LF，不重排、不格式化。

---

## 6. 性能预算

| 格式 | 典型（5 K 字，3 图） | 长文（60 K 字，10 图） | 主要成本              |
| ---- | -------------------- | ---------------------- | --------------------- |
| md   | < 1 ms               | < 1 ms                 | 写盘                  |
| html | 3–8 ms               | 10–20 ms               | 解析 + 图片 base64    |
| docx | 8–20 ms              | 40–80 ms               | XML 构建 + SVG 栅格化 |
| pdf  | 预热后 20–60 ms      | 60–150 ms              | Typst 编译 + 字体     |
| xlsx | 1–3 ms               | —                      | zip 写盘              |

（以上为估算，M0 用真实文档实测后回填本表，并以 `tools/bench.mjs` 设阈值。）

三个必须做的预热：

1. **Typst 字体扫描**是 PDF 唯一的"首次几百毫秒"。`setup` 之后 `thread::spawn` 调
   `converter::warm()`（建 FontBook、编译一次空文档），把成本挪到启动后的空闲窗口。
2. **弹窗打开时**就开始预渲染本文档的 mermaid / 公式（用户选格式的这几百毫秒正好覆盖），
   点"导出"时 `assets` 已在手上。
3. **SVG→PNG 的字体库**（resvg `fontdb`）与 Typst 共用同一份扫描结果。

---

## 7. 依赖与体积

| crate                                      | 用途                                                         | 许可                                    | 体积影响            |
| ------------------------------------------ | ------------------------------------------------------------ | --------------------------------------- | ------------------- |
| `pulldown-cmark` 0.13（已在 `Cargo.lock`） | 事件流解析，开 `ENABLE_MATH`                                 | MIT                                     | 0（已链接）         |
| `docx-rs`                                  | DOCX 构建（TOC / 脚注 / 页眉页脚 / 表格底色 / 图片均已具备） | MIT                                     | 小                  |
| `rust_xlsxwriter`                          | XLSX 写入（样式、列宽、合并、冻结）                          | MIT / Apache-2.0                        | 小                  |
| `resvg` + `usvg` + `fontdb`                | SVG → PNG                                                    | MPL-2.0 / MIT（已在 `deny.toml` allow） | 中                  |
| `image`                                    | 图片探测与 webp/gif 转码                                     | MIT / Apache-2.0                        | 中                  |
| `typst` + `typst-pdf`                      | PDF 排版与导出                                               | Apache-2.0                              | **+10–16 MB（估）** |

两个硬约束：

1. **MSRV**。`workspace.package.rust-version = 1.80`。typst 0.15 需要 rustc ≥ 1.92（当前工具链
   1.99 可用，但要把这个字段抬上去）；若不愿抬，锁 typst 0.13（MSRV 1.80）。**版本必须精确锁定**，
   typst 的 API 在小版本间会动。
2. **体积**。release profile 已经是 `opt-level="s"` + LTO + strip，但排版引擎是"数据 + 代码"双料
   大户。M0 必须实测 release 产物体积，超过 +20 MB 就回到 §12 决策 2 重新选型。

`deny.toml` 的 allow 列表已覆盖上述许可，无需放宽；`NOTICE.md` 需补 typst / docx-rs /
rust_xlsxwriter / resvg 的条目。

---

## 8. 风险与降级

| #   | 风险                                  | 影响             | 对策 / 兜底                                                                      |
| --- | ------------------------------------- | ---------------- | -------------------------------------------------------------------------------- |
| 1   | typst 让安装包显著变大                | 分发成本         | M0 实测；超阈值改走 WebView2 `PrintToPdf`（放弃"纯 Rust"，但 CSS 保真最高）      |
| 2   | TeX → Typst 数学覆盖不全              | 个别公式排版错   | 语料测试 + `warnings` 逐条报告 + 降级为直立文本                                  |
| 3   | docx-rs 不输出 `xml:space="preserve"` | 代码块缩进丢失   | M0 spike 验证；兜底用不换行空格替换连续空格                                      |
| 4   | mermaid SVG 含 `foreignObject`        | 图变成空白框     | 强制 `htmlLabels: false`；导出前自检，命中则**降级为代码块**并告警，绝不输出空白 |
| 5   | 目标机器缺 CJK 字体                   | PDF 出现豆腐块   | 字体链（系统字体优先）+ 缺字检测告警；必要时内置一份开源子集                     |
| 6   | 同名文件已存在                        | 静默覆盖用户文件 | 默认自动加 ` (2)`；显式「另存为」才走保存对话框                                  |
| 7   | 图片过多过大                          | 导出从毫秒变秒级 | 单图 > 8 MB 或总图 > 40 MB 时提示并询问是否继续                                  |
| 8   | 弹窗进启动包                          | 首屏变慢         | 一律走 `chunks.ts` + `Async`，并加一条 bundle 预算断言                           |

---

## 9. 测试与验收

### 9.1 单测（`cargo test -p talc-converter`）

- `parse`：五种 callout、嵌套列表、表格对齐、脚注、行内/块公式、mermaid/canvas 围栏、
  wikilink、任务列表、引用嵌套。
- `emit/*`：IR → 各后端的结构断言（docx 解压后规范化比对 `document.xml` 关键节点；
  html 字符串包含断言；pdf 用 `pdftotext` 断言文本顺序与关键词）。

### 9.2 快照（`test/export/*.md`）

五篇固定语料：全 callout、四类 mermaid、白板、公式合集、宽表 + 代码块。每次改动跑一遍，
产物结构 diff 进 CI（PDF 只比文本，不比字节）。

### 9.3 人工核对清单（每篇都要过）

1. 标题层级在 Word 导航窗格里正确；
2. 五种 callout 的底色/色条/标题与预览一致，跨页不裂；
3. mermaid 四类图（flowchart / sequence / class / pie）无空白、文字不溢出；
4. 白板图形与连线方向正确，无选中框；
5. 行内与块公式位置、上下标、分式、求和上下限正确；
6. 宽表不超版心、表头跨页重复；
7. 代码块缩进与语言标识保留；
8. PDF 里正文可选中、可复制，搜索中文能命中；
9. 目录页码与正文一致（Word 需手动更新域，属预期）；
10. 深色主题下导出，Word/PDF 仍是白底。

### 9.4 性能

`tools/bench.mjs` 增加 `export` 组：五种格式 × 两档文档，记录 p50/p95，设上限（docx ≤ 120 ms、
pdf ≤ 250 ms、其余 ≤ 30 ms）。

---

## 10. 前端改动清单

| 文件                                   | 改动                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| `src/app/export/model.ts`（新）        | 组装 `ExportRequest`：从焦点标签取 `text/path`，`root` 取会话根                  |
| `src/app/export/assets.ts`（新）       | 预渲染 mermaid / canvas / KaTeX，产出 `RenderedAsset[]`；复用 `mermaid.ts` 缓存  |
| `src/app/export/run.ts`（新）          | 调 IPC、toast、失败文案、`reveal_path`                                           |
| `src/app/export/state.ts`（新）        | `exportOpen` / `exportTarget` 信号，`openExport()` 统一入口                      |
| `src/app/export/table.ts`（新）        | 表格导出：`EditorView → 路径` 的处理器注册表（分屏时各栏各认各的）               |
| `src/ui/export/ExportDialog.tsx`（新） | 格式选择 + 配置 + 导出按钮；`chunks.ts` 注册 `exportDialog`                      |
| `src/ui/shell/TitleBar.tsx`            | `NewButton` 右侧加导出图标按钮（`disabled` 跟焦点标签走）                        |
| `src/ui/shell/TabStrip.tsx`            | `items()` 里插入「导出…」，`disabled: !tab.path`                                 |
| `src/notes/layout/Leaf.tsx`            | 同上（笔记标签菜单）                                                             |
| `src/ui/shell/ContextMenu.tsx`         | `FileMenu` 插入「导出…」，未打开则 `disabled`                                    |
| `src/notes/explorer/TreeMenu.tsx`      | `MenuItem` 补 `disabled`；条目按"是否已打开"置灰                                 |
| `src/notes/explorer/actions.ts`        | `menuItems` 增加导出条目                                                         |
| `src/editor/tableWidget.ts`            | `buildBar` 末尾加「导出」符号（分隔线之后），调 `runTableExport(ctx.view, data)` |
| `src/editor/Editor.tsx`                | 挂载时注册 `(view, data) => ...` 处理器，卸载时注销                              |
| `src/app/useGlobalKeys.ts`             | `Ctrl/Cmd+Shift+E`                                                               |
| `src/i18n/zh-CN.json` / `en-US.json`   | `export.*`、`ctx.export`、`errors.export.*`（键必须两边一致）                    |

表格导出按钮的位置与形态（在「对齐」右侧、分隔线之后，图标 + tooltip）是刻意的：工具条已有五个
文字按钮，再加一个文字按钮会挤，而这一项与「+行/−列」不是同一类操作。

---

## 11. 分期

| 阶段 | 内容                                                                                                                | 产出                      | 估时   |
| ---- | ------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------ |
| M0   | 四个技术假设 spike：docx 空格保留 / 表格底色；typst 编译 + CJK；resvg 渲染 mermaid SVG；`htmlLabels:false` 产物自检 | 一份结论 + 体积与耗时实测 | 1–2 天 |
| M1   | crate 骨架 + IR + parse + `md`/`html` 后端 + IPC + 弹窗 + 三个入口 + 顶栏 + 快捷键                                  | 能用，能评审              | 3–4 天 |
| M2   | `docx` 后端全量（callout / 表格 / 代码 / 图片 / 公式位图 / TOC / 页码）                                             | Word 保真达标             | 5–7 天 |
| M3   | `pdf` 后端（Typst World + markup + 数学转换 + 字体）                                                                | PDF 保真达标              | 4–6 天 |
| M4   | `xlsx` + 告警 UI + 基准 + 文档                                                                                      | 收尾                      | 2–3 天 |

合计 **15–22 人日**（单人、熟悉本仓库；不含 DOCX 公式 OMML 的 v2）。

---

## 12. 待确认的四个决策

1. **侧栏菜单对未打开文件的处理**：灰显（严格按"只导出已打开文件"）／读盘导出。
   建议**灰显**，保持单一数据通路。
2. **PDF 引擎**：Typst（+10–16 MB、真文本、纯 Rust）／WebView2 `PrintToPdf`（0 体积、非纯 Rust、
   仅 Windows、异步）。建议 **Typst**，但以 M0 的体积实测为门槛。
3. **DOCX 公式 v1 用位图**（保真、不可编辑）是否接受；OMML 放 v2。
4. **深色主题是否只作用于 HTML**（Word/PDF 固定打印主题）。

---

## 13. 明确不做

- 批量导出、文件夹导出、整库打包；
- 导出为图片 / epub / LaTeX；
- 递归展开 `![[note]]` 嵌入；
- 导出过程改写源文件（导出是纯读）；
- 浏览器模式（`pnpm dev`）下的真实导出：按钮可见但禁用，提示"桌面版可用"。

---

## 14. 落地记录（实现后回填）

四步都已完成，PR 栈见 #167 / #168 / #169 / #170。与上面方案的差异只有三处，
其余按原计划执行。

### 14.1 与方案的差异

| 项           | 方案                  | 落地                                 | 原因                                                                                                                              |
| ------------ | --------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| HTML 公式    | KaTeX HTML + 内嵌字体 | **MathML**（Rust 侧 `latex2mathml`） | KaTeX 的视觉版依赖它的 woff2 字体，单文件导出要内嵌约 500KB 字体；字体缺席时字形会叠在一起。MathML 由浏览器原生排版，零字体零脚本 |
| 数学资产通道 | 前端预渲染公式 HTML   | **删除**                             | 公式改在 Rust 侧转，`RenderedAsset` 只剩 mermaid / canvas                                                                         |
| DOCX 公式    | v1 位图，v2 OMML      | **直接 OMML**                        | TeX→OMML 的常用子集实现下来约 500 行，比"先位图再返工"省事，且公式可编辑                                                          |

### 14.2 实测性能（release，2 页样张含 2 张图）

| 格式 | 耗时   | 说明                     |
| ---- | ------ | ------------------------ |
| md   | 0 ms   | 直出                     |
| html | < 1 ms | 含 CSS 生成与图片 base64 |
| docx | 53 ms  | 含 2 张 SVG 的 2× 栅格化 |
| pdf  | 24 ms  | Typst 编译               |
| xlsx | 4 ms   | 4×4 表格                 |

预热（字体索引 + 空文档编译）113 ms，在 `setup` 之后的独立线程里跑。

### 14.3 踩到的三个坑（都写进了代码注释）

1. **Typst 0.15 的公式不吃外层 `#set text`**：数学内容按基础样式排版，必须额外
   `#show math.equation: set text(...)`，否则报 `no font could be found`。
2. **Typst 的 FontBook 键是小写**：`#set text(font: "Microsoft YaHei")` 选不到字体，
   要写 `"microsoft yahei"`。
3. **docx-rs 不声明 `xmlns:m`**：注入 `<m:oMath>` 前必须给根元素补命名空间，
   否则 Word 打开会报"内容有问题"。

### 14.4 测试产物

统一在 `test/export/`（该目录不入库）：

```
test/export/
  sample.md               原稿：五种 callout、表格、代码、公式、图表、脚注
  assets/{mermaid,canvas}-1.svg   图表替身（前端不在场时的预渲染结果）
  out/sample.{md,html,docx,pdf}
  out/sample-table.xlsx
```

重新生成：`cargo run -p talc-converter --example fixtures`
（`/test/` 在 `.gitignore` 里，产物只用于本地目视核对与 Word/Excel 打开验证。）

---

## 附：2026-12-15 体积收敛后的实现（以代码为准）

导出后端最初静态链接 Typst、resvg、syntect、rust_xlsxwriter、ureq 等依赖，主程序从
4.26MB 涨到约 42.6MB（`Cargo.lock` 445 → 719 包）。现改为：

| 能力     | 现在的实现                                                                                                                        |
| -------- | --------------------------------------------------------------------------------------------------------------------------------- |
| PDF      | 复用单文件 HTML，由系统 Edge/Chrome 无头 `--print-to-pdf` 生成（真文本、矢量图；不依赖 Typst，`pageNumbers` 在 PDF 路径暂不生效） |
| DOCX     | `docx-rs` + 前端 Canvas 预栅格化的 PNG；本地 SVG 图片与 GIF/WebP 在 Word 里降级为占位                                             |
| 代码高亮 | 前端 highlight.js（与预览共用注册表）算成逐行色块，经 `RenderedAsset.spans` 传入；后端只负责着色                                  |
| 远程图片 | 前端调用 Rust 命令 `fetch_remote_image`（系统 `curl`），避开 WebView CORS；`ureq`/TLS 已移除                                      |
| XLSX     | `emit/xlsx.rs` 直接拼 SpreadsheetML + `zip`，不再依赖 `rust_xlsxwriter`                                                           |
| 图片处理 | 直接解析 PNG IHDR / 用 `zune-jpeg` + `png` 转码，不再依赖 `image`                                                                 |
| 数学公式 | HTML 用 `latex2mathml`（MathML）；Word 用 OMML；PDF 由 Chromium 渲染 MathML                                                       |

开发构建产物：`target/debug/talc.exe` 约 9.7MB（9.29 MiB）；`release` 经 LTO 后
`target/release/talc.exe` 约 7.5MB（7.12 MiB）；`Cargo.lock` 从 719 包降到 493 包。

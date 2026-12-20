<p align="center">
  <img src="docs/assets/talc-icon.png" alt="Talc 图标" width="88" />
</p>

<h1 align="center">Talc</h1>

<p align="center">
  <strong>一个全能的Markdown编辑器</strong><br />
  <sub>An all-in-one Markdown editor</sub>
</p>

<p align="center">
  博客、笔记、单文件三种模式；源码、混合、直观三种视图。<br />
  直接编辑仓库里的 <code>.md</code>，Git、站点、导出和双链都在同一个应用里。
</p>

<p align="center">
  <a href="#和常见编辑器的区别">区别</a> ·
  <a href="#三种模式">模式</a> ·
  <a href="#功能">功能</a> ·
  <a href="#常用键位">键位</a> ·
  <a href="#技术架构">架构</a> ·
  <a href="#开始使用">开始使用</a> ·
  <a href="CONTRIBUTING.md">贡献</a> ·
  <a href="DECLAUDE.md">政策声明</a>
</p>

<p align="center">
  <a href="docs/README.en.md">English version / 英文版</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/stage-prototype-6f8f77?style=flat-square" alt="阶段：可用原型" />
  <img src="https://img.shields.io/badge/Tauri-2-orange?style=flat-square" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/Rust-1.92+-dea584?style=flat-square" alt="Rust 1.92+" />
  <img src="https://img.shields.io/badge/SolidJS-1.9-blue?style=flat-square" alt="SolidJS 1.9" />
  <img src="https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-6f8f77?style=flat-square" alt="许可证：MIT OR Apache-2.0" />
</p>

> 当前状态：**可用原型**，尚未发布安装包，界面与内部格式可能调整。浏览器模式使用内存样例数据，真实文件与 Git 操作只在桌面版可用。

> [!IMPORTANT]
> 本项目实行 [DECLAUDE.md](DECLAUDE.md) 强制政策：严禁使用 Claude、Claude Code 及任何 Anthropic 及其子公司的 AI 模型、产品与 Agent 参与本项目的任何贡献。参与贡献前请先阅读。

> [!IMPORTANT]
> **安装步骤（Windows）**
>
> 1. 双击运行 `.exe` 安装程序。
> 2. 选择安装位置（默认装到 C 盘，可以改到别的盘）。
> 3. 按向导选择安装位置、确认文件关联，最后勾选「运行 Talc」完成。
>
> **Windows 提示“未知发布者 / 已保护你的电脑”？**
>
> 点击「更多信息」→「仍要运行」。项目完全开源，可自行审查，属于误报。
>
> **杀毒软件（火绒、卡巴斯基等）拦截？**
>
> 同样是误报，添加信任即可。
>
> **为什么会被拦截？** Talc 是个人开发者维护的早期开源项目，暂时没有购买代码签名证书的打算；未签名的安装包会被 Windows SmartScreen 标为“未知发布者”，也更容易被杀毒软件的启发式规则误判，并不代表程序有恶意行为。

<p align="center">
  <img src="docs/assets/feature-grid.svg#gh-light-mode-only" alt="Talc 功能卡片：博客、笔记、简单、三种视图、属性表单、站点与发布、公式图表白板、导出、主题与沉浸" width="100%" />
  <img src="docs/assets/feature-grid-dark.svg#gh-dark-mode-only" alt="Talc 功能卡片：博客、笔记、简单、三种视图、属性表单、站点与发布、公式图表白板、导出、主题与沉浸" width="100%" />
</p>

## 和常见编辑器的区别

| 常见选择                           | 强在哪                 | 不足 / Talc 的做法                                                                                  |
| ---------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------- |
| Typora、iA Writer 等写作编辑器     | 排版舒服，适合单篇写作 | 不处理仓库里的 Git、front-matter 与发布。Talc 在真实仓库里写，旁边就是变更、站点和发布检查。        |
| Obsidian、Logseq 等知识库          | 双链、图谱、插件生态强 | 博客发布和站点配置较弱。Talc 打开普通 Markdown 文件夹，能只读导入 Obsidian 配置，也能管理博客站点。 |
| VS Code + Markdown 插件            | 自由、可扩展           | 预览、属性、Git、发布要自己配插件。Talc 把这些做成内置功能。                                        |
| Notion、语雀等在线文档             | 协作和托管方便         | 数据在云端，格式受平台限制。Talc 只编辑本地文件，没有数据库和专有语法。                             |
| Hexo、Hugo、VitePress + 任意编辑器 | 构建和发布成熟         | 写作、图片、主题、配置要在终端和编辑器之间来回切。Talc 把这些放进一个窗口，仓库结构和构建命令不变。 |

## 三种模式

每个模式有自己的标签、窗格布局、工具面板、状态栏和快捷键。切换模式时，各模式的缓冲区、光标与撤销栈保留。每个模式最多 4 个窗格，标签可以拖拽分屏或移到其他窗格。

| 模式     | 用途               | 界面                                                                                                            |
| -------- | ------------------ | --------------------------------------------------------------------------------------------------------------- |
| **博客** | 写文章、页面并发布 | 文章库（草稿 / 已发布 / 页面 / 仓库文件）、文章搜索、大纲、Git 变更、站点控制台、发布前检查；源码模式右侧带预览 |
| **笔记** | 长期积累与双链笔记 | 文件树、搜索替换、标签、书签、反链 / 出链 / 大纲 / 属性右栏、图谱、日记、模板、历史版本、回收站、命令面板       |
| **简单** | 打开文件写完就走   | 没有侧栏和工具面板，只有标题栏和编辑区；从启动台「新建空白文档」进入                                            |

## 功能

### 编辑

- 源码、混合、直观三种视图共用同一个编辑器，切换时不改写文件、不丢撤销栈。源码模式有行号、语法高亮和缩略图；直观模式有格式栏和 `/` 菜单。
- front-matter 用表单编辑，写回时只改被修改的字段，注释、键序和引号保持原样。
- 表格可直接编辑：单元格导航、增删行列、对齐，可导出为 `.xlsx`。
- 支持 GitHub 提示块（Note / Tip / Important / Warning / Caution）、VitePress 容器（`::: tip`、`::: warning` 等）、脚注、任务列表、`[[双链]]`、`![[嵌入]]`、`@` 提及；图片可粘贴或插入，复制到附件目录，支持编辑、删除引用或移入回收站。
- 直观模式复制可选 Markdown、纯文本或富文本（Word 兼容），富文本保留标题、列表、表格、代码与提示块格式。
- 公式：行内 `$x$` 与块级 `$$`，KaTeX 渲染，可用 MathLive 面板或 LaTeX 源码编辑。图表：Mermaid 支持流程图、时序图、类图、状态图、甘特图、饼图，提供表单和源码两种编辑方式。白板：`canvas` 代码块内可画矩形、椭圆、箭头和文字。三类扩展按模式开关，按需加载。
- 文件被其他程序修改时会提示，可对比差异、载入磁盘版本或保留本地修改。

### 博客与站点

- 文章库区分草稿、已发布、页面和仓库文件；文章搜索支持 `date:2026`、`draft:true`、`kind:page` 等 front-matter 过滤和 `-` 排除。
- 识别 Hugo、Hexo、VitePress、VuePress、Docusaurus、Astro 六种框架，也能按 Markdown 目录推断普通文件夹。新建博客会生成可直接运行的最小骨架。
- 站点控制台包含：配置表单（带说明和风险提示）、配置文件与数据表编辑、主题管理（切换、删除、更新）、GitHub 主题市场（按星数排序，`git clone` 安装带进度和取消）、开发服务器（安装依赖、启动停止、日志、应用内预览）、站点检查（目录冲突、未声明的作者 / 标签 / 分类法、未知 schema 字段、侧栏死链）。
- 发布前检查：缺失图片、失效链接、未闭合代码块、缺少 front-matter 或必填字段、遗留待办标记。
- 导出 Markdown、HTML、Word、PDF。HTML 可选主题并内嵌图片；Word 和 PDF 支持纸张、页边距、页码、目录、缩放、行高、图片宽度、代码高亮等选项；PDF 通过系统 Chromium（Edge / Chrome）打印。输出默认写在源文件旁边。

### Git

- 变更面板：暂存、取消暂存、丢弃、并排或统一差异视图、生成提交信息、提交、提交并推送。
- 历史与分支：提交历史与逐文件差异、创建和切换分支、获取远端、合并到当前分支，冲突时可选择保留我方或对方版本，或中止合并。
- 编辑器内显示当前行相对基线的增删。读操作走 libgit2 并按 `.git/HEAD` 缓存，写操作与网络操作走系统 `git`。

### 笔记

- 本地索引：搜索、反链、出链、标签、大纲、双链补全、图谱和改名联动都查同一份内存索引，索引可随时重建。
- 搜索支持 `tag:#项目`、`path:日记/`、`file:2026`、`section:小节`、`line:42`、`task:todo`、`"精确短语"` 和 `-排除`，支持全部替换。
- 右栏显示反链、出链、大纲和属性；标签按层级展开；支持书签、最近打开、随机笔记（跳过归档目录）。
- 图谱分全局和局部，可按标题、标签筛选，切换孤立节点和未解析链接；布局在 Worker 中计算，支持缩放、平移、拖动固定节点和双击聚焦。
- 日记：可配置目录、文件名格式和模板，支持今天 / 昨天 / 明天。模板支持 `{{title}}`、`{{date}}`、`{{time}}`、`{{date:FORMAT}}`，内置空白、会议记录、读书笔记、周计划预设。
- 历史版本：每次保存前留一份快照，同一文件最多 20 份、保留 7 天、最小间隔 15 秒，可预览并恢复到缓冲区。
- 回收站：删除先进入 `.talc/trash`，可预览、恢复、彻底删除或清空。打开带 `.obsidian` 的文件夹时只读读取日记、模板、附件等配置。

### 桌面体验

- 启动台：最近工作区、置顶收藏，可拖拽卡片布局（继续写、新建、打开、收藏、日历、时钟），支持搜索和极简布局。
- 外观：深色、浅色、米色三套主题，八套预设主题色（另有自定义与跟随系统），三档字号和正文宽度，紧凑 / 标准两种密度。
- 沉浸写作（`F11`）：进入原生全屏，可在设置里逐项选择保留顶栏、模式切换、侧栏、状态栏、格式栏和退出按钮；沉浸中最多两栏。
- 所有快捷键可在设置里改键、清空或恢复默认，并检测冲突；界面支持简体中文和 English；Windows 下可注册 `.md` 文件关联，双击文件由单实例窗口打开。

## 常用键位

所有命令都可以在 **设置 → 快捷键** 中修改。

| 组合                          | 博客 / 简单               | 笔记                |
| ----------------------------- | ------------------------- | ------------------- |
| `Ctrl+S`                      | 保存                      | 保存                |
| `Ctrl+N`                      | 新建                      | 新建笔记            |
| `Ctrl+O`                      | 打开文件                  | 快速切换            |
| `Ctrl+K` / `Ctrl+P`           | 侧栏搜索（仅博客）        | 命令面板            |
| `Ctrl+Shift+F`                | 全局搜索（仅博客）        | 全局搜索            |
| `Ctrl+E`                      | 直观 / 混合 / 源码        | 直观 / 混合 / 源码  |
| `Ctrl+Shift+B`                | 显示 / 隐藏侧栏（仅博客） | 显示 / 隐藏左栏     |
| `Ctrl+Alt+P`                  | 显示 / 隐藏源码预览       | 显示 / 隐藏源码预览 |
| `Ctrl+Shift+T`                | 切换主题                  | 切换主题            |
| `F11`                         | 沉浸写作                  | 沉浸写作            |
| `Ctrl+Shift+E`                | 导出当前文件              | 导出当前文件        |
| `Ctrl+Shift+H`                | 返回启动台                | 返回启动台          |
| `Ctrl+,`                      | 设置                      | 设置                |
| `Ctrl+W`                      | 关闭当前标签              | 关闭当前标签        |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | 下一 / 上一标签           | 下一 / 上一标签     |
| `Ctrl+\` / `Ctrl+Shift+\`     | 向右 / 向下分屏           | 向右 / 向下分屏     |
| `Ctrl+Shift+W`                | 关闭当前窗格              | 关闭当前窗格        |
| `Ctrl+Z` / `Ctrl+Shift+Z`     | 撤销 / 重做               | 撤销 / 重做         |
| `Esc`                         | 关闭浮层 / 退出沉浸       | 关闭浮层 / 退出沉浸 |

编辑器格式快捷键：`Ctrl+B` 粗体、`Ctrl+I` 斜体、`Ctrl+Shift+X` 删除线、`` Ctrl+` `` 行内代码、`Ctrl+Shift+K` 链接、`Ctrl+Alt+1/2/3` 一至三级标题、`Ctrl+Alt+Q` 引用、`Ctrl+Shift+7/8/9` 有序 / 无序 / 任务列表、`Ctrl+Alt+C` 代码块。

笔记模式另有：`Ctrl+Alt+←/→` 后退 / 前进、`Ctrl+Alt+D` 今日日记、`Ctrl+Shift+L` 反链面板、`Ctrl+Alt+B` 收藏当前笔记、`Ctrl+Alt+R` 随机笔记、`Ctrl+Alt+G` 全局图谱、`Ctrl+Alt+H` 历史版本、`F1` 帮助。

## 技术架构

Tauri 2 桌面壳；前端 SolidJS + TypeScript（strict）+ Vite + CodeMirror 6；Markdown 用 markdown-it，公式用 KaTeX + MathLive，图表用 Mermaid，代码高亮用 highlight.js。业务逻辑放在 Rust workspace 的 12 个 crate 中，命令层只做参数校验和转发：

- `talc-core` / `talc-md` / `talc-watch` / `talc-assoc` / `talc-open`：错误码与路径工具、front-matter 文本改写、300ms 防抖的文件监听、Windows `.md` 文件关联、从资源管理器打开文件。
- `talc-vault` / `talc-index` / `talc-git`：文件读写、回收站、附件与历史快照；笔记索引、搜索替换、双链与图谱；libgit2 读取与系统 git 写入、分支与合并。
- `talc-site` / `talc-dev` / `talc-job` / `talc-converter`：六种静态站点识别与站点控制台、开发服务器进程与预览代理、后台任务进度与取消、HTML / DOCX / XLSX / PDF 导出。
- 跨进程调用集中在 `src/ipc/`，结构体以 Rust 为源头用 `ts-rs` 生成 TypeScript 绑定，错误码由 `talc-core::codes` 生成前端码表。
- 编辑、装饰、光标、字数等每键路径在 TypeScript；I/O、进程、目录遍历、Git、搜索、文章库等放在 Rust。
- 启动只加载外壳与启动台，编辑器、各模式和面板按需加载并在空闲时预取。
- 检查命令覆盖类型、lint、格式、错误码、绑定漂移、文件行数、样式和首屏包体；Rust 370+ 单元测试（`pnpm test:rust`），前端 50 个测试文件 / 429 项测试（`pnpm test`）。

## 开始使用

尚未发布安装包，克隆仓库后本地运行：

```bash
pnpm install
pnpm dev          # 浏览器演示（内存样例数据），http://localhost:5183
pnpm tauri dev    # 桌面应用（真实文件、Git、站点与导出）
pnpm tauri build  # 构建三种安装包：MSI + NSIS（bundle/）+ HTML 向导（bundle/installer/）
```

需要 Node.js ≥ 20、pnpm 12（与 `packageManager` 一致）、Rust ≥ 1.92（`Cargo.toml` 的 `rust-version`），以及 Tauri 2 对应平台的系统依赖（Windows 为 WebView2 与 MSVC 工具链）。

```bash
pnpm check        # typecheck + lint + format + IPC / 行数 / 错误码 / 样式 / i18n 检查
pnpm test         # 前端 Vitest
pnpm test:rust    # cargo test --workspace --exclude talc
cargo test -p talc # 应用壳测试（先 pnpm build，会嵌入 dist/）
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
```

浏览器模式用于 UI 开发，真实文件读写、Git、站点控制台、导出和文件关联只在桌面版可用。更多约定见 [CONTRIBUTING.md](CONTRIBUTING.md) 和 [AGENTS.md](AGENTS.md)。

## 当前边界

- 可用原型，尚未发布安装包，界面和内部格式可能调整。
- 不含云同步、账号和多人协作，没有移动端。
- 站点开发服务器需要本机已安装 Node、包管理器或 Hugo 等工具；主题市场需要网络和 `git`。
- PDF 导出依赖系统已安装 Chromium 内核浏览器（Edge / Chrome）。
- `.md` 文件关联目前只支持 Windows；Obsidian 库只读导入目录和模板 / 附件等配置，不解析插件和专有语法。

## 许可

MIT OR Apache-2.0 © [leipishu](https://github.com/leipishu)

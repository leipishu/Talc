<p align="center">
  <img src="docs/assets/talc-icon.png" alt="Talc 图标" width="88" />
</p>

<h1 align="center">Talc</h1>

<p align="center">
  <strong>一个全能的Markdown编辑器</strong><br />
  博客、笔记、草稿三种模式各自独立，源码留在 Git 仓库里。
</p>

<p align="center">
  <a href="#为什么是-talc">特性</a> ·
  <a href="#三种模式">模式</a> ·
  <a href="#常用键位">键位</a> ·
  <a href="#开始使用">运行</a> ·
  <a href="CONTRIBUTING.md">贡献</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/stage-prototype-6f8f77?style=flat-square" alt="阶段：可用原型" />
  <img src="https://img.shields.io/badge/Tauri-2-orange?style=flat-square" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/SolidJS-1.9-blue?style=flat-square" alt="SolidJS 1.9" />
  <img src="https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-6f8f77?style=flat-square" alt="许可证：MIT OR Apache-2.0" />
</p>

> 当前状态：**可用原型**。界面与内部格式仍可能调整；浏览器模式使用内存样例数据。

<p align="center">
  <img src="docs/assets/feature-grid.svg#gh-light-mode-only" alt="Talc 的六项能力：博客、笔记、简单、三种视图、属性表单、主题与沉浸" width="100%" />
  <img src="docs/assets/feature-grid-dark.svg#gh-dark-mode-only" alt="Talc 的六项能力：博客、笔记、简单、三种视图、属性表单、主题与沉浸" width="100%" />
</p>

## 为什么是 Talc

它不托管内容，也不要求把文章搬进另一个数据库。Talc 直接编辑仓库里的 `.md` 文件，
同时把写作时用得上的东西放在手边：Git 变更、文章属性、双链、反链、图谱和预览。

- **三种模式，各自独立。** 博客写文章和页面，笔记积累长期知识，简单模式打开文件就写。
  每个模式有自己的工具条、侧栏、状态栏和快捷键；切换时缓冲、光标与撤销栈原样恢复。
- **一个文档，三种视图。** 源码、混合、所见即所得共用同一个编辑器实例。切换只换装饰层，
  不改写源文件，也不丢撤销栈。所见即所得带格式栏，代码块按语言着色，源码模式有行号与
  中文友好的等宽字体。
- **属性是表单，不是 YAML 拼字符串。** front-matter 用控件编辑，写回时只替换被修改的标量，
  注释、键序和引号风格保持原样。
- **博客模式贴着 Git 工作。** 文章库分开草稿、已发布、页面与仓库文件；大纲、变更、站点和
  发布前检查都在侧栏。源码模式右侧显示预览，「站点」面板展示探测与配置结果。当前预览只用
  内置排版，边界见下文。
- **笔记模式有索引，不靠全盘扫描。** 搜索、反链、出链、标签、大纲、双链补全和改名联动
  查同一份本地索引。正文里 `Ctrl+点击` `[[双链]]` 跳转，解析不到的链接会先确认再建同名笔记。
- **写得久也不乱。** `Ctrl+Shift+F` 隐藏除正文外的一切；深色、浅色、米色三套主题，
  五套主题色，三档字号和正文宽度；笔记里还有日记模板、书签、图谱与历史快照。

## 三种模式

| 模式 | 用它做什么   | 界面里有什么                                                                                      |
| ---- | ------------ | ------------------------------------------------------------------------------------------------- |
| 博客 | 文章与页面   | 文章库（草稿 / 已发布 / 页面 / 仓库文件）、大纲、Git 变更、站点、发布前检查；源码模式右侧显示预览 |
| 笔记 | 长期积累     | 文件树、快速切换、语法搜索、标签、书签、图谱；右侧反链 / 出链 / 大纲 / 属性；日记模板与历史快照   |
| 简单 | 打开文件就写 | 只有编辑区，没有工具条和侧栏                                                                      |

## 常用键位

| 组合                      | 博客 / 简单 | 笔记               |
| ------------------------- | ----------- | ------------------ |
| `Ctrl+S`                  | 保存        | 保存               |
| `Ctrl+O`                  | 打开文件    | 快速切换           |
| `Ctrl+P` / `Ctrl+K`       | 侧栏搜索    | 命令面板           |
| `Ctrl+Shift+F`            | 沉浸写作    | 全局搜索           |
| `Ctrl+E`                  | —           | 直观 / 混合 / 源码 |
| `Ctrl+Z` / `Ctrl+Shift+Z` | 撤销 / 重做 | 撤销 / 重做        |
| `Ctrl+\` / `Ctrl+Shift+\` | —           | 左右 / 上下分屏    |
| `Ctrl+,`                  | 设置        | 设置               |
| `Esc`                     | 关闭浮层    | 关闭浮层           |

简单模式没有侧栏和搜索面板，`Ctrl+K` 在它里面不响应。

## 开始使用

当前没有发布安装包。克隆仓库后按 [CONTRIBUTING.md](CONTRIBUTING.md) 的步骤在本地运行。
浏览器模式使用内存样例数据，方便看界面；真实文件与 Git 操作只在桌面壳中可用。

想改代码、跑检查或了解目录结构，也从 [CONTRIBUTING.md](CONTRIBUTING.md) 开始。

## 当前边界

- 可用原型，界面和内部格式仍可能调整。
- 笔记的 Canvas（JSON Canvas 画布，见 `docs/rfc/0007` P3）尚未实现。
- 站点主题预览尚未实现。预览目前只有内置排版，且只在源码模式下出现，见
  `docs/adr/0005-preview-resolver.md`。
- 浏览器模式是 UI 开发环境，不是功能降级版的产品。

## 技术栈与文档

Rust + Tauri 2，SolidJS + TypeScript + Vite + CodeMirror 6。Markdown 渲染用 markdown-it，
公式用 KaTeX，图表用 Mermaid。业务逻辑在 `talc-core`、`talc-md`、`talc-vault`、`talc-index`、
`talc-git` 等 crate 里。架构决策见 `docs/adr/`，探索性方案见 `docs/rfc/`。

## 许可

MIT OR Apache-2.0

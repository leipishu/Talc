# Talc

本地优先的 Markdown 笔记 / 博客写作工具。现在的桌面版本是**纯 Rust + GPUI**：直接打开原生窗口渲染，没有 WebView，也没有 Tauri。

> 分支说明：`main` 仍是旧的 Tauri + SolidJS 版本；GPUI 重写在 `gpui-rewrite` 上推进，逐步合入。

![阅读与图标](docs/assets/p3c-icons.png)

## 现在能做什么

- 打开一个本地库，浏览文件树、折叠目录、按标签页阅读与切换。
- 三种视图：阅读（Markdown 渲染）、混合（左编辑右预览）、源码（带行号的编辑器）。
- 编辑与保存：脏标记、800ms 节流自动保存、切标签/关标签前强制落盘。
- 快速切换（标题栏「快速打开」或 `Ctrl+P`）：按最近打开与模糊匹配筛选文件。
- 全文搜索与「全部替换」，走 `talc-index` 的索引，不遍历全库。
- 历史版本：`talc-vault` 在覆盖保存前留快照，可预览与回滚。
- Git 面板：分支、领先/落后、变更列表、最近 40 条提交。
- 设置中心：外观（3 主题 × 5 强调色、字号/栏宽/密度/动效）、编辑器、笔记、博客、能力开关、高级、关于。
- 新建笔记：按 `templates/*.md` 套模板，文件名做非法字符校验。
- 帮助面板、外部修改提示、原应用的 41 个描边图标。

## 运行

前置：Windows（GPUI 的 DirectX 后端）、Rust 1.100.0（`rust-toolchain.toml` 已固定）。

```powershell
cargo run -p talc-desktop
```

打开库的两种方式：启动后在左侧「文件」区选择，或设置环境变量：

```powershell
$env:TALC_VAULT = 'D:\notes'; cargo run -p talc-desktop
```

状态文件：`%APPDATA%\Talc\ui-state.json`（设置、最近打开、会话）。库内数据：`.talc/snapshots`（历史版本）、`.talc/index`（索引缓存）。

截图工具（每个改动做视觉对比用）：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\shot.ps1 -Theme dark -Vault D:\notes -Out docs/assets/x.png
```

## 目录

| 路径                | 说明                                                       |
| ------------------- | ---------------------------------------------------------- |
| `crates/talc-desktop` | GPUI 应用：窗口、外壳、面板、`theme.rs`、图标资源           |
| `crates/talc-app`   | 与界面无关的状态层：布局树、会话、设置、偏好、排序           |
| `crates/talc-index` | 笔记索引：解析、链接、查询、替换、改名联动、图谱             |
| `crates/talc-vault` | 文件树、读写、回收站、附件、快照                             |
| `crates/talc-watch` | 库级文件监听与防抖                                          |
| `crates/talc-git`   | Git 状态、日志、diff、分支与写操作                           |
| `crates/talc-site`  | 站点识别、文章库、发布检查                                   |
| `crates/talc-md`    | front-matter 与 Markdown 渲染                               |
| `crates/talc-core`  | `AppError`、路径规范化等共享原语                             |

## 还在补的部分

- 图谱是节点视图（环形布局、点击打开）；力导向布局、边绘制与拖拽缩放待补。
- 附件可以从已入 `attachments/` 的文件里插入链接；粘贴/拖入文件的上传流程待接。
- 替换栏目前只有「全部替换」；Markdown 语法高亮、更多快捷键键位仍在补齐。
- 外部修改检测在切换标签时触发，还不是文件监听。

差异与进度都记在 [`docs/visual-diff.md`](docs/visual-diff.md) 与 [`docs/ui-component-map.md`](docs/ui-component-map.md)。

## 文档

- [`docs/adr/`](docs/adr/) 架构决策
- [`docs/rfc/`](docs/rfc/) 探索性方案
- [`docs/migration-logic-map.md`](docs/migration-logic-map.md) 逻辑下沉与 IPC 替换清单
- [`AGENTS.md`](AGENTS.md) 仓库约定（架构约束、编码规范、CI）

## 许可

MIT OR Apache-2.0，详见 `LICENSE-MIT`、`LICENSE-APACHE` 与 `NOTICE.md`。

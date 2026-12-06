# UI 组件映射（WebView → GPUI）

阶段 3 的迁移台账：每个原 WebView 组件用什么 GPUI 实现、来自组件库还是手写、用了哪些关键模式。

## 约定

- 组件来源统一为 `gpui-kit` 0.12（锁定 `gpui-pre` 0.3.15 + `gpui-component` 0.12）。
  它在 crate 根部 re-export 了 `gpui`、`gpui-base`、`gpui-component` 与图标资源，
  应用只依赖它一个，不再单独引 `gpui`。
- **能用组件库的一律用组件库**：`button`、`input`、`select`、`popover`、`menu`、`dialog`、`sheet`、
  `dock`、`tab`、`list`、`virtual_list`、`tree`、`resizable`、`table`、`tooltip`、`notification`、
  `command`、`form`、`switch`、`slider`、`checkbox`、`radio`、`badge`、`kbd`、`spinner`、`empty`、
  `description_list`、`diff`、`highlighter`、`icon`、`title_bar`、`status_bar`。
- 组件库没有的才手写，并标明是否用了 `deferred`（层级）与 `stop_propagation`（阻断冒泡）。
- 所有颜色/尺寸取自 `crates/talc-desktop/src/theme.rs` 的令牌，不写死色值或像素。

## 组件映射

| 原组件（`src/`）                                                               | 职责                | GPUI 实现                                               | 来源                       | 关键模式                                   | 阶段 |
| ------------------------------------------------------------------------------ | ------------------- | ------------------------------------------------------- | -------------------------- | ------------------------------------------ | ---- |
| `ui/shell/TitleBar.tsx`                                                        | 顶栏与拖拽区        | `TitleBar` 容器 + 自绘布局                              | `title_bar` + 手写布局     | `window.start_window_move()`               | P3b  |
| `ui/shell/WindowControls.tsx`                                                  | 最小化/最大化/关闭  | `TitleBar` 自带窗口控件；无系统栏时用 `window_ext` 控制 | `title_bar` / `window_ext` | —                                          | P3b  |
| `ui/shell/TabStrip.tsx`                                                        | 标签条与拖拽排序    | `TabBar` + 自有布局树                                   | `tab`                      | 拖拽预览用 `deferred`                      | P3b  |
| `ui/shell/Sidebar.tsx`                                                         | 侧栏容器与尺寸      | `Resizable` 或 `sidebar`                                | `resizable` / `sidebar`    | —                                          | P3b  |
| `ui/shell/Splitter.tsx`                                                        | 分屏拖拽与比例      | `Resizable` 的 `split`；比例写回 `talc-app::layout`     | `resizable`                | 拖拽中 `stop_propagation`                  | P3b  |
| `ui/shell/Stage.tsx`                                                           | 主舞台与模式切换    | 手写容器                                                | 手写                       | —                                          | P3b  |
| `ui/shell/ModeMenu.tsx`                                                        | 模式下拉            | `Popover` + `menu`                                      | `popover` + `menu`         | 点击外部关闭：overlay + `stop_propagation` | P3b  |
| `ui/shell/ContextMenu.tsx`                                                     | 右键菜单            | `menu::PopupMenu`（锚点定位）                           | `menu`                     | `deferred` + overlay；关闭点击不穿透       | P3b  |
| `ui/shell/TooltipLayer.tsx`                                                    | 悬浮提示            | `tooltip` 的 hover 卡片                                 | `tooltip` / `hover_card`   | 层级用 `deferred` + priority               | P3b  |
| `ui/shell/DropRegion.tsx`                                                      | 拖放提示            | 手写 overlay                                            | 手写                       | `deferred`（盖在内容之上）                 | P3b  |
| `ui/shell/PaperEmpty.tsx`、`WorkspaceFallback.tsx`                             | 空状态              | `empty`                                                 | `empty`                    | —                                          | P3b  |
| `ui/Launcher.tsx`                                                              | 启动页              | 手写舞台 + `empty`                                      | 手写 + `empty`             | —                                          | P3d  |
| `ui/brand.tsx`、`ui/icons.tsx`                                                 | 品牌与图标          | `gpui-kit` 图标集 + 自绘 SVG                            | `icon`                     | —                                          | P3b  |
| `ui/Select.tsx`                                                                | 下拉选择            | `select` / `combobox`                                   | `select`                   | 弹出层层级与关闭语义                       | P3b  |
| `ui/ChipInput.tsx`                                                             | 标签输入            | `input` 的多值模式                                      | `input`                    | —                                          | P3c  |
| `ui/CommandPalette.tsx`                                                        | 命令面板            | `command` 的 palette                                    | `command`                  | `deferred` 全屏浮层                        | P3b  |
| `ui/RenameInput.tsx`                                                           | 就地重命名          | `input` 内联                                            | `input`                    | Esc/失焦提交                               | P3b  |
| `ui/CheckPanel.tsx`                                                            | 发布检查列表        | `list` + `badge`                                        | `list`                     | —                                          | P3d  |
| `ui/Outline.tsx`                                                               | 大纲导航            | `list` + `virtual_list`                                 | `list`                     | —                                          | P3c  |
| `ui/editor/EditorSurface.tsx`                                                  | 编辑区容器/装饰     | 手写编辑宿主 + `input::TextInput` 的文本能力            | `input` + 手写             | 光标/选区自绘：`deferred` 装饰             | P3c  |
| `ui/editor/Toolbar.tsx`                                                        | 格式工具条          | `toolbar` + `button`                                    | `toolbar`                  | —                                          | P3c  |
| `ui/blog/BlogWorkspace.tsx`                                                    | 博客工作区          | 复用外壳与编辑器容器                                    | 组合                       | —                                          | P3d  |
| `ui/blog/ArticleLibrary.tsx`                                                   | 文章库列表          | `table` / `virtual_list`                                | `table`                    | —                                          | P3d  |
| `ui/blog/SitePanel.tsx`                                                        | 站点面板            | `sheet` / `group_box`                                   | `sheet`                    | 覆盖层 `deferred`                          | P3d  |
| `ui/blog/BlogFooter.tsx`                                                       | 博客页脚            | 手写                                                    | 手写                       | —                                          | P3d  |
| `ui/props/PropsBar.tsx`、`PropsForm.tsx`                                       | front-matter 编辑   | `form` + `input` + `select`                             | `form`                     | —                                          | P3d  |
| `ui/settings/SettingsDialog.tsx`                                               | 设置弹窗            | `dialog` + `sidebar` 分区                               | `dialog`                   | `Root` 承载模态；焦点陷阱                  | P3d  |
| `ui/settings/controls.tsx`                                                     | 设置控件族          | `switch` / `slider` / `checkbox` / `select`             | 组件库                     | —                                          | P3d  |
| `ui/settings/sections/*`                                                       | 七类设置页          | `form` + 组件库控件                                     | `form`                     | —                                          | P3d  |
| `ui/GitPanel.tsx`                                                              | Git 面板            | `tab` + `list` + `diff`                                 | `tab` / `diff`             | —                                          | P3d  |
| `ui/git/BranchTab.tsx`                                                         | 分支切换            | `list` + `input`                                        | `list`                     | —                                          | P3d  |
| `ui/git/ChangesTab.tsx`                                                        | 变更列表            | `virtual_list` + `checkbox`                             | `virtual_list`             | —                                          | P3d  |
| `ui/git/HistoryTab.tsx`                                                        | 提交历史            | `virtual_list`                                          | `virtual_list`             | —                                          | P3d  |
| `ui/git/DiffView.tsx`、`DiffBody.tsx`、`diffRows.tsx`                          | diff 展示           | `diff` 组件 + `virtual_list`                            | `diff`                     | —                                          | P3d  |
| `ui/git/CommitBody.tsx`                                                        | 提交表单            | `form` + `input`                                        | `form`                     | —                                          | P3d  |
| `notes/NotesApp.tsx`                                                           | 笔记模式装配        | 复用外壳与布局树                                        | 组合                       | —                                          | P3b  |
| `notes/shell/Ribbon.tsx`                                                       | 活动条              | 手写图标栏 + `tooltip`                                  | 手写 + `tooltip`           | 选中态用 accent token                      | P3b  |
| `notes/shell/TopBar.tsx`                                                       | 笔记顶栏            | 手写（面包屑 + 操作）                                   | 手写                       | 菜单用 `deferred`                          | P3b  |
| `notes/shell/StatusBar.tsx`                                                    | 状态栏              | `status_bar`                                            | `status_bar`               | —                                          | P3b  |
| `notes/shell/Welcome.tsx`                                                      | 未打开库            | `empty` + `button`                                      | `empty`                    | —                                          | P3b  |
| `notes/explorer/FileExplorer.tsx`                                              | 文件树容器          | `tree`                                                  | `tree`                     | —                                          | P3b  |
| `notes/explorer/TreeBody.tsx`                                                  | 虚拟化树体          | `virtual_list` + `tree` 行模型                          | `virtual_list`             | —                                          | P3b  |
| `notes/explorer/Row.tsx`                                                       | 树行（重命名/拖拽） | 手写行 + `input` 内联                                   | 手写 + `input`             | 拖拽指示 `deferred`                        | P3b  |
| `notes/explorer/TreeMenu.tsx`                                                  | 树右键菜单          | `menu`                                                  | `menu`                     | 点击外部关闭 + `stop_propagation`          | P3b  |
| `notes/explorer/TrashPanel.tsx`                                                | 回收站              | `list` + `dialog`（确认）                               | `list` / `dialog`          | —                                          | P3d  |
| `notes/layout/PaneGrid.tsx`                                                    | 布局树渲染          | 递归渲染 `talc-app::layout` 的树                        | 手写                       | 分隔条 `deferred`                          | P3b  |
| `notes/layout/Leaf.tsx`、`LeafBody.tsx`                                        | 叶子标签组          | `tab` + 编辑器宿主                                      | `tab` + 手写               | —                                          | P3b  |
| `notes/layout/PaneSplitter.tsx`                                                | 拖拽改比例          | `resizable` 或手写拖拽                                  | `resizable`                | 拖拽期间 `stop_propagation`                | P3b  |
| `notes/layout/ConflictBar.tsx`                                                 | 外部修改冲突条      | `alert` + `button`                                      | `alert`                    | —                                          | P3c  |
| `notes/aside/Aside.tsx`                                                        | 右栏容器            | `resizable` + `tab`                                     | `resizable`                | —                                          | P3c  |
| `notes/aside/{Backlinks,Outgoing,Outline,Props}Pane.tsx`                       | 右栏四视图          | `list` / `description_list`                             | 组件库                     | —                                          | P3c  |
| `notes/search/SearchView.tsx`、`Toolbar.tsx`                                   | 搜索结果与工具条    | `input` + `virtual_list` + `highlighter`                | 组件库                     | —                                          | P3c  |
| `notes/search/ReplaceBar.tsx`                                                  | 替换栏              | `input` + `button`                                      | 组件库                     | —                                          | P3c  |
| `notes/search/SearchResults.tsx`                                               | 结果列表            | `virtual_list`                                          | `virtual_list`             | —                                          | P3c  |
| `notes/palette/Palette.tsx`                                                    | 快速切换            | `command` + `input`                                     | `command`                  | `deferred` 浮层                            | P3b  |
| `notes/palette/PaletteList.tsx`                                                | 候选列表            | `list`                                                  | `list`                     | —                                          | P3b  |
| `notes/graph/GraphView.tsx`、`GraphCanvas.tsx`                                 | 图谱视图与画布      | 手写 canvas 绘制（布局沿用 Rust/Worker）                | 手写                       | tooltip 菜单 `deferred`                    | P3d  |
| `notes/graph/menu.tsx`                                                         | 图谱右键菜单        | `menu`                                                  | `menu`                     | 同上                                       | P3d  |
| `notes/snapshots/SnapshotsDialog.tsx`                                          | 历史版本            | `dialog` + `list`                                       | `dialog`                   | 模态在 `Root` 下                           | P3d  |
| `notes/templates/{NewNote,Template}Dialog.tsx`、`TemplateList.tsx`             | 模板与新建          | `dialog` + `list` + `input`                             | 组件库                     | —                                          | P3d  |
| `notes/daily/DailySetupDialog.tsx`                                             | 日记初始化          | `dialog` + `form`                                       | `dialog`                   | —                                          | P3d  |
| `notes/tags/TagsPane.tsx`                                                      | 标签云              | `tag` + `list`                                          | `tag`                      | —                                          | P3d  |
| `notes/bookmarks/BookmarksPane.tsx`                                            | 书签                | `list`                                                  | `list`                     | —                                          | P3d  |
| `notes/help/HelpPanel.tsx`                                                     | 帮助                | `sheet` + `accordion`                                   | `sheet`                    | —                                          | P3d  |
| `notes/onboarding/Onboarding.tsx`、`Tour.tsx`、`Steps.tsx`、`ConceptHints.tsx` | 引导/导览/提示      | 手写 overlay + `hover_card`                             | 手写 + `hover_card`        | 全屏 `deferred` + 高 priority              | P3d  |

## 手写组件的模式自查

| 手写组件                       | `deferred` | `stop_propagation`           | 说明                         |
| ------------------------------ | ---------- | ---------------------------- | ---------------------------- |
| 右键菜单 / 模式下拉 / 命令面板 | 是         | 是（弹出层内部为空处理器）   | 点击外部关闭的标配组合       |
| 分屏拖拽预览                   | 是         | 是（拖拽期间阻断子元素点击） | 落位高亮不能参与命中测试     |
| 拖放提示 / 引导浮层            | 是         | 视情况                       | 覆盖在内容之上，不能挤动布局 |
| 编辑器装饰（光标、选区、双链） | 是         | 否                           | 装饰层只画、不接收事件       |

## P3b 落地情况

已实现（`crates/talc-desktop/src/shell.rs`）：

| 组件             | 实现                             | 说明                                                                                            |
| ---------------- | -------------------------------- | ----------------------------------------------------------------------------------------------- |
| 标题栏           | 手写                             | 应用名、库名、快速打开、主题 chip、窗口控件（最小化/最大化/关闭）；拖动区 `start_window_move()` |
| 活动条（Ribbon） | 手写                             | 文件/搜索/标签/书签/图谱五个入口，当前只有「文件」启用                                          |
| 文件树           | 手写行 + `talc-vault::list_tree` | 目录折叠、当前文件高亮、点击打开；行级虚拟化留 P3c（当前库规模小）                              |
| 标签条           | 手写                             | 活动态、关闭按钮；拖拽排序在 P4                                                                 |
| 正文             | 手写只读视图                     | 源文渲染，字号/行高/栏宽取令牌；编辑器与预览在 P3c                                              |
| 状态栏           | 手写                             | 路径 + 字数（中英混排口径与 WebView 版一致）                                                    |
| 快速打开         | 手写浮层                         | 列出最近打开的文件；搜索输入框与排名在 P3c 接 `input` + `talc-app::palette`                     |

与本文开头「优先用组件库」的偏差，以及原因：

- **标签条与文件树手写**：组件库的 `tab`/`tree` 绑定它自己的布局与主题体系，而布局树与主题在 P2/P3a 已经落在
  `talc-app` 与 `theme.rs`。两套模型混用会出现「同一处两种底色」。P3c 评估把 `Dock`/`TabBar` 接过来，
  先把主题对齐（`gpui-component::Theme` 与 `theme.rs` 双向映射）再切换。
- **右键菜单、下拉框、分屏**：P4 的两个 Issue（#52 点击外部关闭、#55 分屏拖拽）会整体替换，
  现在不做半成品。

## 图标

原 WebView 版的图标在 `src/ui/icons.tsx`（41 个 16×16 描边图标）。`tools/icons-to-svg.mjs` 把它们转成
`crates/talc-desktop/assets/icons/*.svg`，`src/icons.rs` 用 `include_bytes!` 编进二进制，`assets.rs` 实现
`AssetSource`；渲染用 `svg().path("icons/IconX.svg")`，颜色由 `currentColor` 继承主题令牌。

新增图标：在 `icons.tsx` 里改，然后重新跑 `node tools/icons-to-svg.mjs`，不要手写 SVG。

## 分层与生命周期

- 弹层、菜单、对话框都要挂在 `gpui-kit::open_window` 建出的 `Root` 下；`Root` 负责模态层与焦点。
- 状态放 `Entity`，跨面板共享的规则用 `talc-app`（P2 已下沉），I/O 用 `cx.spawn` 起任务。
- 组件库初始化只在启动时调一次：`gpui_kit::init(cx)`。

## 验收方式

每迁移一个组件：`cargo run -p talc-desktop` + `tools/shot.ps1` 截图，与 WebView 版本同尺寸截图对比，
差异记入 [`visual-diff.md`](./visual-diff.md)。

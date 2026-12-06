# 前端逻辑下沉盘点（P2）

本文件回答三件事：TypeScript 里有哪些非 UI 逻辑、它们各自归哪个 Rust 模块、以及 Tauri 的 IPC 命令怎么换成 Rust 调用。

先纠正一处前提：前端是 **SolidJS**（`solid-js` + CodeMirror 6），不是 React / Vue / Svelte。盘点以 `src/` 的实际代码为准。

## 判定口径

- **纯展示逻辑**（条件渲染、样式切换、DOM/Canvas 绘制）留 UI 层，阶段 3 随组件重写。
- **纯业务规则**（恢复、迁移、裁剪、排序、筛选、校验、格式化）下沉 Rust，必须能脱离窗口单测。
- **I/O 与副作用**（文件读写、监听、轮询、索引宿主）已经在 `talc-*` crate 或需要长驻状态，不下沉到 UI。
- **每键/每帧路径**（字数、装饰、光标、diff）按 ADR 0008 留在 UI 侧。
- 本次只新增 Rust 实现与测试，**不删 TypeScript 调用点**：`main` 上的 Tauri 版本仍要靠它们运行，
  删除随阶段 3 的 UI 迁移一起做。这段时间两套实现并存，是本阶段的已知风险，靠同名规则 + 两端测试盯住。

## 1. 本次已下沉（`talc-app`）

新增 crate `src-tauri/crates/talc-app`，不依赖 `gpui`、不依赖 `tauri`、不做 I/O。共 65 个单测。

| 原文件                                     | 逻辑描述                                                                       | 目标 Rust 模块            | 覆盖的边界                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------ | ------------------------- | ------------------------------------------------------------------------------- |
| `src/notes/layout/layoutTree.ts`（233 行） | 窗格布局树：拆分/移除/规范化、比例夹取 0.15–0.85、叶子上限 4、几何邻居与分隔条 | `talc-app::layout`        | 第 5 个叶子被拒绝、只删到剩一个时提升兄弟节点、`ratio` 非有限值回 0.5、邻居方向 |
| `src/notes/store/session.ts`（213 行）     | 工作区载荷恢复：标签收敛、坏树降级、树与标签表交叉引用剪枝、v3 旧会话迁移      | `talc-app::notes_session` | 悬空标签引用被剪掉、坏布局退成单叶子、`live` → `wysiwyg`、只迁一次              |
| `src/notes/store/workspace.ts`（106 行）   | 写盘瘦身：干净标签不存正文、脏标签原样保留；读会话三级降级                     | `talc-app::notes_session` | 干净标签正文被清空且标 `stale`、脏标签一个字不丢、坏载荷退空白                  |
| `src/app/modes/state.ts`（331 行）         | 博客/简单模式会话：标签分组、投影写回、副栏恢复、`live` 迁移、写盘编码规则     | `talc-app::mode_session`  | 单文档会话补出标签、空副栏不恢复、失效的 `activeTab` 让位、迁移后不写 notes 段  |
| `src/app/settings.ts`（290 行）            | 设置结构、逐字段收敛、v1→v2 迁移、patch 合并、`system` 主题解析、主题轮换      | `talc-app::settings`      | 一个坏字段不连坐其余字段、白名单外的字号/延迟被拒、坏 JSON 回退旧键再回默认     |
| `src/app/capabilities.ts`（45 行）         | 能力开关：缺字段算开、坏载荷回默认                                             | `talc-app::prefs`         | 缺字段为开、坏 JSON 回默认、开关序列化往返一致                                  |
| `src/app/recent.ts`（35 行）               | 每个模式的最近打开：去重前插、上限 5、跨模式取最近一条                         | `talc-app::prefs`         | 重复打开提到最前、超上限截断、模式之间不共享                                    |
| `src/app/blogConfig.ts`（65 行）           | 按仓库根分存的博客配置，未改字段保持默认                                       | `talc-app::prefs`         | 换仓库不串、坏条目整条跳过、空根拒绝更新                                        |
| `src/notes/palette/fuzzy.ts`（66 行）      | 模糊匹配：子序列命中，连续/词首/靠前加权，标题 > 别名 > 路径                   | `talc-app::palette`       | 连续命中高于跳着命中、精确/前缀优先、只命中子序列                               |
| `src/notes/palette/items.ts`（119 行）     | 笔记排名（`#tag` 查询）、空查询先最近再补齐、命令按使用次数加权                | `talc-app::palette`       | 结果上限 40、补齐去重、使用次数封顶 50、不匹配的命令不冒出来                    |

设计取舍：

- `SessionStorage` trait 对应 TypeScript 侧的 `SessionStorage` 接口，GPUI 里换成落盘实现，测试里是内存实现。
- id 生成由调用方注入（`IdGen`），既保留了原实现的"缺 id 就补"行为，又让测试能断言具体 id。
- 主题只到"把 `system` 解析成三档"为止，`dataset` 与 `matchMedia` 归界面层。

## 2. 待下沉（阶段 3 随 UI 迁移）

这些逻辑同样属于 Rust，但依赖尚未存在的 GPUI 应用骨架（长驻 `Entity`、异步任务、事件循环），
在阶段 2 单独实现会变成没人调用、也没法验证的代码。列在这里作为阶段 3 的清单。

| 原文件                                                        | 逻辑描述                                                               | 目标 Rust 模块                            |
| ------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------- |
| `src/app/modes/tabs.ts`（349 行）                             | 标签状态机：上限 12 且优先淘汰非脏、关闭后邻居顶上、分屏搬移、拖拽重排 | `talc-app::tabs`                          |
| `src/app/document.ts`（254 行）                               | 打开/保存主流程：并发读、stale 补读防空覆盖、EOL 还原、快照、改名联动  | `talc-app::document` + `talc-vault`       |
| `src/app/hydrate.ts`（79 行）、`src/editor/kit/loader.ts`     | stale 标签按需补读、并发去重、后台补齐                                 | `talc-app::hydrate`                       |
| `src/app/watch.ts`（110 行）、`src/notes/store/conflicts.ts`  | 2 秒轮询指纹、自写忽略窗、变更分流                                     | `talc-watch`（轮询删除，改事件）          |
| `src/app/gitState.ts`（75 行）                                | `git status` 单飞 + 排队 + 80ms 防抖                                   | `talc-app::git_status`                    |
| `src/doc/frontmatter.ts`（230 行）                            | 切块、改单键、块列表整段替换、多行列表解析                             | `talc-md::frontmatter`（补块列表能力）    |
| `src/doc/eol.ts`（24 行）                                     | 记住每个文件的换行符并在写回时还原                                     | `talc-vault::DecodedText` 加 EOL 字段     |
| `src/doc/fields.ts`（136 行）                                 | 六种静态站点的 front-matter 字段规格                                   | `talc-site` 或 `talc-app::props`          |
| `src/notes/index/lookup.ts`（131 行）                         | 相对 → 根 → basename → 别名 → 最短的解析顺序                           | `talc-index::resolve`（已有，删 TS 副本） |
| `src/notes/index/state.ts`（145 行）                          | 按变更路径增量合并 briefs、150ms 合并窗口                              | `talc-index::Index::upsert`（已有）       |
| `src/notes/store/config.ts`（150 行）                         | 按库根分存的笔记配置与白名单校验                                       | `talc-app::config`                        |
| `src/notes/store/{tabs,pane,history,bookmarks}.ts`（~570 行） | 孤儿标签清理、关闭选邻居、前进后退 80 条、书签与最近 50 条             | `talc-app::session`                       |
| `src/notes/templates/templates.ts`                            | 模板目录前缀筛选、重名加序号                                           | `talc-app::templates`                     |
| `src/notes/daily/{daily,template}.ts`                         | 日期 token、日记相对路径、非法字符降级                                 | `talc-app::daily`                         |
| `src/notes/onboarding/{store,tourStore,hints}.ts`             | 引导/导览/提示的持久化与游标                                           | `talc-app::onboarding`                    |
| `src/notes/graph/positions.ts`                                | 按库缓存节点坐标、4000 上限、600ms 延迟写                              | `talc-app::session`                       |
| `src/notes/graph/force.ts`（277 行）                          | Barnes–Hut 力导向积分                                                  | `talc-app::graph` 或独立 crate            |
| `src/notes/search/useReplace.ts`                              | 替换后刷新打开标签、跳过脏文件                                         | `talc-app::document`                      |
| `src/notes/links/open.ts`                                     | 行定位重试、未解析链接就地建文件与首次确认                             | `talc-app::navigation`                    |
| `src/notes/snapshots/restore.ts`                              | 回滚落点策略：有视图只换缓冲区，否则写盘                               | `talc-app::document`                      |

## 3. 留在 UI 层或直接删除

**留 UI**（对应"重画视图"，不是逻辑迁移）：`useGlobalKeys.ts`、`modes/view.ts` 的视图缓存、
`editor/livePreview.ts`、`blocks.ts`、`inline.ts`、`tableWidget.ts`、`graph/{canvas,draw,input}.ts`、
`explorer/virtual.ts`、`explorer/treeKeys.ts`、`app/chunks.ts`、`app/preload.ts`、`app/store.ts` 的 toast、
`modes/registry.ts`、`i18n` 查表本身。

**按 ADR 0008 暂留**：`src/app/text.ts` 的增量字数统计是每键路径，阶段 3 随编辑器整体移植到 Rust，
不单独下沉。

**直接删除，不移植**：`src/notes/demo.ts`、`src/notes/index/demo/*`（浏览器样例库，纯 Rust 后没有存在理由）、
`src/perf/marks.ts`（换成 tracing / GPUI 自带 profiler）、`notes/store/conflicts.ts` 的轮询部分
（`talc-watch` 已有事件）。

## 4. IPC 替换清单

现状：`src/ipc/` 共 **56 次 `invoke`**（`notes.ts` 18、`index.ts` 21、`git.ts` 17），另有 1 次在
`src/main.tsx:35`（`app_ready`）绕过了单一出口；`generate_handler!` 注册 **57 个命令**（`src-tauri/src/lib.rs:47-105`）。

校验列：`N` = 仅 `talc_core::normalize`，`D` = 仅补默认值，`—` = 无。

| IPC 命令                                                         | 现实现（crate 调用）                           | 校验 | GPUI 侧替换                                                          |
| ---------------------------------------------------------------- | ---------------------------------------------- | ---- | -------------------------------------------------------------------- |
| `read_document`                                                  | `talc_vault::read_text`                        | N    | 直接调用；路径规范化留在 crate 入口                                  |
| `write_document`                                                 | `talc_vault::write_text`                       | N    | 同上                                                                 |
| `file_stamp`                                                     | `talc_vault::stamp`                            | N    | 同上                                                                 |
| `notes_stamps`                                                   | 循环 `talc_vault::stamp`，逐项吞错为 `None`    | N    | 保留批量语义：返回与入参等长的 `Vec<Option<Stamp>>`                  |
| `open_external`                                                  | 内联起进程 + 协议白名单                        | —    | 白名单下沉 `talc_core`，与前端 `links.ts` 共用一处定义               |
| `create_note` / `create_dir`                                     | `talc_vault::create_note` / `create_dir`       | N    | 直接调用                                                             |
| `rename_path` / `trash_path`                                     | `talc_vault::rename_path` / `trash_path`       | N    | 直接调用                                                             |
| `reveal_path`                                                    | 平台分支 + 存在性检查                          | N    | 存在性检查下沉 `talc_vault`                                          |
| `list_tree`                                                      | `talc_vault::list_tree`                        | N+D  | `depth` 默认值改由参数结构体的 `Default` 提供                        |
| `save_attachment`                                                | `talc_vault::save_attachment`                  | N    | 直接调用                                                             |
| `notes_probe_obsidian`                                           | `talc_vault::probe_obsidian`                   | N    | 直接调用                                                             |
| `write_conflict`                                                 | `talc_vault::write_conflict`                   | N    | 直接调用                                                             |
| `list_trash` / `restore_trash` / `purge_trash` / `empty_trash`   | `talc_vault::*`                                | N    | 直接调用                                                             |
| `notes_save`                                                     | `talc_vault::write_text_with_snapshot_encoded` | N    | 直接调用；`encoding` 默认 `utf-8` 由参数结构体给                     |
| `notes_read_encoded`                                             | `talc_vault::read_text_detected`               | N    | 直接调用；顺手删掉无效的 `let _ = normalize(&root)?`                 |
| `notes_snapshots` / `notes_snapshot_read`                        | `talc_vault::list_snapshots` / `read_snapshot` | N    | 直接调用                                                             |
| `detect_site`                                                    | `talc_site::detect`                            | N    | 直接调用                                                             |
| `list_articles`                                                  | `talc_site::list_articles`                     | N    | 直接调用                                                             |
| `new_article`                                                    | `talc_site::create_article`                    | N+D  | `draft` 默认值进参数结构体                                           |
| `check_document`                                                 | `talc_site::check`                             | N    | 空串路径归一为 `None` 的规则进 crate                                 |
| `git_status`                                                     | `talc_git::status`                             | N    | 直接调用；外层加单飞缓存（`talc-app::git_status`）                   |
| `git_snapshot` / `git_log`                                       | `talc_git::snapshot` / `log_cached`            | N+D  | `limit` 默认值进参数结构体                                           |
| `git_diff_structured`                                            | `talc_git::diff_parsed`                        | N+D  | `staged` 默认 false                                                  |
| `git_commit_detail`                                              | `talc_git::commit_detail`                      | N    | 直接调用                                                             |
| `git_branches`                                                   | `talc_git::branches`                           | N    | 直接调用                                                             |
| `git_checkout` / `git_create_branch`                             | `talc_git::checkout` / `create_branch`         | N    | 直接调用                                                             |
| `git_fetch`                                                      | `talc_git::fetch`                              | N    | 直接调用（起系统 git）                                               |
| `git_merge` / `git_merge_abort`                                  | `talc_git::merge` / `merge_abort`              | N    | 直接调用                                                             |
| `git_resolve`                                                    | `talc_git::resolve`                            | N    | `side` 白名单已在 crate                                              |
| `git_stage` / `git_unstage` / `git_discard`                      | `talc_git::*`                                  | N    | 直接调用                                                             |
| `git_commit`                                                     | `talc_git::commit`                             | N+D  | 空 `files` 的默认值进参数结构体                                      |
| `git_push`                                                       | `talc_git::push`                               | N    | 直接调用                                                             |
| `notes_index_open` / `notes_index_rebuild` / `notes_index_close` | `IndexHost::{open,rebuild,close}`              | —    | 换成 GPUI 里长驻的 `Entity<IndexHost>`，`cx.spawn` 起建库任务        |
| `notes_meta` / `notes_briefs`                                    | `Index::briefs` / `briefs_of`                  | —    | 经 `Entity` 读索引，根切换时重开                                     |
| `notes_search`                                                   | `Index::search`                                | D    | `limit` 默认 500 进参数结构体                                        |
| `notes_replace`                                                  | `Index::replace` + `reload`（写盘后回灌）      | —    | 保留"写后回灌"时序                                                   |
| `notes_links` / `notes_headings` / `notes_tags`                  | `Index::links_of` / `headings` / `tags`        | —    | 直接读索引                                                           |
| `notes_graph`                                                    | `Index::graph`                                 | D    | `GraphQuery::default`                                                |
| `notes_rename`                                                   | `Index::rename`                                | D    | `update_links` 默认 true                                             |
| `notes_resolve`                                                  | `Index::resolve`                               | —    | 直接调用                                                             |
| `app_ready`                                                      | 内联 `window.show()`                           | —    | 改成 GPUI 窗口创建后的首个回调；顺带把 `src/main.tsx` 的越界调用消掉 |

事件替换：

| 现机制                                               | GPUI 侧                                                     |
| ---------------------------------------------------- | ----------------------------------------------------------- |
| `notes://index` 事件（`index_host.rs` 推送索引进度） | 索引宿主存 `Entity`，界面 `cx.subscribe` 状态变化           |
| `talc-watch` 的库级事件（300ms 防抖）                | 监听线程 → `cx.emit`，界面按事件更新文件树与标签            |
| 前端 2 秒轮询（`watch.ts` / `conflicts.ts`）         | 删除，改由监听事件驱动；GPUI 侧只在窗口激活时做一次全量校准 |
| `localStorage` 的所有读写                            | `SessionStorage` / 偏好落盘实现，写 `.talc/` 或平台配置目录 |

## 5. 已知风险

1. **双实现漂移**：Rust 侧规则已落地，但 Tauri 版本仍跑 TS 版。两边规则一致性靠同名单测
   （TS 侧 `layoutTree.test.ts`、`store/session.test.ts` 与 Rust 侧测试用例对齐）盯到阶段 3 删除 TS 为止。
2. **存储格式**：`talc.sessions.v3`、`talc.notes.workspace.v1`、`talc.settings.v2` 的键名与字段名不变，
   Rust 侧用 `serde(rename_all = "camelCase")` 对齐；`app_ready` 之外的载荷若改形状，必须同时改两侧。
3. **平台差异**：`localStorage` 有配额与同步写入语义，GPUI 落盘要改成异步写 + 原子替换，否则会话可能被写坏。

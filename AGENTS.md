# AGENTS.md · Talc 工作约定

本文件面向在本仓库内工作的 AI 代理与开发者。事实源优先级：**代码与配置 > `docs/` > `README.md`**。
README 与 ADR 记录的是意图，不是当前实现；冲突时以代码为准，并在改动中顺手修正文档漂移。

## 项目形态

- Tauri 2 桌面应用。前端 SolidJS + TypeScript + Vite + CodeMirror 6；Rust workspace
  （`src-tauri` 应用壳 + `talc-core` / `talc-md` / `talc-vault` / `talc-site` / `talc-git`）。
- 主分支为 `main`。
- `pnpm dev` 在浏览器中运行，使用内存样例数据；真实文件与 Git 操作只在桌面 shell 中可用。
  浏览器模式是 UI 开发环境，不是功能降级版的产品。

## 目录职责（以代码为准）

| 路径                                   | 职责                                                                                |
| -------------------------------------- | ----------------------------------------------------------------------------------- |
| `src/app/`                             | 应用装配、全局状态、快捷键、文档打开文件流程                                        |
| `src/app/modes/`                       | 模式注册表与会话：blog / notes / simple 三套独立状态                                |
| `src/layout/`                          | 窗格布局树（纯函数）与分隔条；博客与笔记共用                                        |
| `src/editor/`                          | CodeMirror 6 集成、装饰层、三种视图、实时预览                                       |
| `src/preview/`                         | Markdown 渲染与预览容器                                                             |
| `src/ui/`                              | 外壳、面板、模式工作区；`src/ui/git/` 为 Git 专用组件                               |
| `src/notes/index/`                     | 笔记索引的前端层：状态、查询门面、本地链接解析                                      |
| `src/notes/graph/`                     | 图谱：Worker 力导向、Canvas 绘制、过滤与位置缓存                                    |
| `src/notes/daily/`                     | 日记路径、模板变量替换；纯字符串处理，不读写磁盘                                    |
| `src/notes/snapshots/`                 | 历史版本：列表、预览、回滚（回滚不直接写盘）                                        |
| `src/ext/`                             | 扩展块：公式 / Mermaid / 白板的渲染、开关读取与补渲染                               |
| `src/ui/ext/`                          | 扩展块的可视化编辑器（公式 / 图表 / 白板三个面板）                                  |
| `src/ipc/`                             | 与 Rust 的类型化边界，**唯一**允许调用 `invoke` 的地方                              |
| `src/doc/`、`src/i18n/`、`src/styles/` | front-matter、双语文典、设计令牌                                                    |
| `src-tauri/src/commands/`              | Tauri 命令层：`vault` / `git` / `site` / `notes` / `assoc` 五组，只做参数校验与转发 |
| `src-tauri/crates/`                    | 全部业务逻辑；可独立编译、可单测                                                    |
| `src-tauri/crates/talc-index`          | 笔记索引：解析、链接解析、查询、替换、改名联动、图谱                                |
| `src-tauri/crates/talc-vault`          | 文件树、读写、回收站、附件、快照（`.talc/snapshots`）                               |
| `src-tauri/crates/talc-watch`          | 库级文件监听与 300ms 防抖，不认识索引                                               |
| `src-tauri/crates/talc-assoc`          | `.md` 文件关联：注册表读写与状态查询；只有 Windows 有实现                           |
| `src-tauri/windows/`                   | NSIS 安装器钩子：文件关联复选框与它的注册表写入 / 清理                              |

## 不可绕过的架构约束

1. **模式隔离。** `src/app/modes/types.ts` 中每个 `ModeId` 拥有一份 `ModeSession`；
   标签按布局树里的叶子 id（`LeafId`，最多 4 叶）分组，树的纯函数在 `src/layout/layoutTree.ts`。
   不要引入跨模式的共享可变状态，不要在 simple 模式挂侧栏工具（其 `tools` 为空数组）。
2. **IPC 单一出口。** 新增后端能力必须同时做三件事：在 `src/ipc/` 定义类型化封装并在
   每个函数首行调用 `requireDesktop()`；在 `src-tauri/src/commands/` 对应的域文件里增加命令；在
   `src-tauri/src/lib.rs` 的 `generate_handler!` 注册。禁止在组件里直接 `invoke`。
   跨 IPC 的结构体以 Rust 为唯一事实源：加 `#[derive(TS)]` 与
   `#[ts(export, export_to = "../../../../src/ipc/bindings/")]`（路径相对**crate 的 src 目录**，
   不是文件所在目录），跑 `pnpm gen:bindings` 生成到 `src/ipc/bindings/`（不要手改、
   不要格式化），前端只 `export type` 再导出，不再手写 interface。`u64` 要标
   `#[ts(type = "number")]`，否则生成 `bigint`。改字段不重新生成，CI 的
   `ipc bindings` 步骤会失败。
3. **命令层保持薄。** Rust 命令只做路径规范化与参数校验，业务放进 crate。错误用
   `talc_core::AppError { code, detail }`：`code` 是稳定的点分标识，`detail` 仅供开发者，
   永不直接呈现给用户。错误码只从 `talc_core::codes` 取，不要写字面量；前端码表
   `src/ipc/codes.ts` 由 `pnpm gen:codes` 生成，文案是 `errors.<code>`，缺一个
   `pnpm check:codes` 就会失败。
4. **文件系统只走自有命令。** `capabilities/default.json` 明确未启用 fs 插件；不要为图
   方便加权限。`open_external` 只放行 `http://`、`https://`、`mailto:`，不要放宽白名单。
5. **索引是缓存，不是真相。** 笔记的搜索、反链、出链、标签、大纲、双链补全都走
   `talc-index`，不要再写"遍历全库逐文件读"的查询。索引可以随时丢弃重建；
   任何不一致以磁盘为准。新增跨文件查询时先想"能不能加进索引"，不能才另说。
6. **边界按性能实测划分。** 每键/每帧路径（文档状态、装饰、光标、字数、diff）留在
   TypeScript；I/O、进程、目录遍历、批量扫描（Git、文件树、全文搜索、文章库、发布检查）
   留在 Rust。跨进程只做“一次交互一次往返”，不做每键 IPC。依据见 `docs/adr/0008`。
7. **三种视图共用文档。** `source` / `hybrid` / `wysiwyg` 只切换装饰层，不改写源文件、
   不重建编辑器状态；撤销栈与光标必须保留。视图是**标签级**状态：栏内那个按钮改自己
   那一栏，顶栏那组改全部窗格（各栏不一致时一个都不点亮）。别把顶栏改回"只改焦点栏"，
   依据见 `docs/adr/0016`。
8. **文案走 i18n。** 面向用户的字符串一律 `t("key")`；键由 `src/i18n/zh-CN.json` 推导，
   `en-US.json` 必须键完全一致，缺键在编译期失败。现存少量硬编码中文是遗留债，不要新增。
9. **按需加载。** 工作区与面板通过 `src/app/async.tsx` 的 `Async` 注册（键与加载函数
   统一放在 `src/app/chunks.ts`），首帧后由 `preload.ts` 预取；新增重量级组件时沿用
   `modes/registry.ts` 的模式，不要塞进启动包。**不要给常驻外壳套 `Suspense`**：
   Solid 的 Suspense 计数器会被子树里任何一次资源重取触发，整块界面被拆掉换 fallback
   再重建，表现就是切标签、点双链时全屏闪一帧。依据见 `docs/adr/0012`。
10. **图谱不重算索引里已有的东西。** 过滤、局部跳数、未解析节点都在
    `talc-index::Index::graph` 里算；前端只做布局与绘制。布局必须留在 Worker
    （`src/notes/graph/graph.worker.ts`），不要把力导向搬回主线程——依据见
    `docs/adr/0013`。
11. **扩展能力按模式开关、按需下载。** 公式 / 图表 / 白板的默认值在
    `src/app/features.ts`，持久化在 `src/app/extensions.ts`，读取只经
    `src/ext/features.ts`。KaTeX 与 Mermaid 只能动态 `import`；`markdown-it`
    只输出占位元素，由 `src/ext/hydrate.ts` 在 DOM 挂上之后补渲染。新增一类块要
    同时改：`blockSource` 的别名、`markdownRules` 的占位、`hydrate` 的补渲染、
    `extBlocks` 的块装饰、`ui/ext` 的编辑器。依据见 `docs/adr/0015`。
12. **行数有棘轮。** `pnpm check:lines`（`tools/line-budget.mjs`）扫描 `src-tauri/`：
    不在 `tools/line-budget.json` 白名单里的 `.rs` 超过 400 行直接失败，白名单里的只允许
    变小。拆文件用纯移动 + `mod` 重导出，不要顺手改逻辑；`pub` 按 crate 需要收紧。

13. **拖拽落点只有一套口径。** 分区几何在 `src/layout/dropZones.ts`（纯函数、有单测），
    拖拽状态在 `src/ui/shell/dropTarget.ts`（一个联合类型：插入 / 移入 / 分屏 / 不可用）。
    不要在组件里另写阈值或第二个落点信号——渲染与结算读同一个值，才不会"高亮 A、执行 B"。
14. **快照是安全网，不是版本库。** 笔记的保存走 `notes_save`（覆盖前留一份），
    回滚只把文本放回缓冲区、由保存落盘；不要让新的写盘路径绕开快照，也不要
    放宽"20 份 / 7 天 / 15 秒最小间隔"而不改 RFC-0007 §4.9。
15. **运行时注入的样式必须能过 CSP。** `index.html` 里有内联 `<style>`（启动帧），
    Tauri 会给它注入 nonce 并把 `'nonce-…'` 加进 `style-src`；按 CSP 规范，源列表里
    一旦出现 nonce/hash，`'unsafe-inline'` 就整条失效。CodeMirror 的主题、Mermaid 的
    图样式、MathLive 的字体都是在运行时 `document.createElement("style")` 注入的，
    它们拿不到那个 nonce，于是只在打包产物里被静默拦掉——表现是"编辑器掉样式、
    字号设置不起作用"，而 `pnpm dev`（浏览器、无 CSP）一切正常。因此
    `tauri.conf.json` 必须保留 `"dangerousDisableAssetCspModification": ["style-src"]`，
    让 `style-src` 停在 `'self' 'unsafe-inline'`；`script-src` 的 hash 加固照旧。
    别再往 `index.html` 里加内联脚本，也不要为了"更严格"把这一项删掉。

## 编码规范（工具强制）

- TypeScript：`strict`、`noUnusedLocals`、`noUnusedParameters`、`verbatimModuleSyntax`
  （类型导入必须写 `import type`）。ESLint：复杂度 ≤ 15、文件 ≤ 300 行、函数 ≤ 60 行、
  参数 ≤ 5、嵌套 ≤ 4，禁用 `any` 与非空断言；`console` 仅允许 `warn` / `error`。
- Prettier：行宽 100、双引号、分号、尾逗号、`arrowParens: always`。
  `.editorconfig` 规定 2 空格缩进（Rust 4 空格）、LF、文件末尾换行；格式冲突时以
  Prettier / rustfmt 的实际输出为准。
- Rust：workspace 级 `unsafe_code = forbid`，clippy 级 `unwrap_used` / `expect_used` /
  `panic` 为 `deny`。测试模块可用 `#[allow(clippy::unwrap_used)]` 局部豁免（见
  `talc-core/src/lib.rs`）。CI 执行 `cargo fmt --all -- --check` 与
  `cargo clippy --workspace --all-targets -- -D warnings`。
- 校验命令：`pnpm check`（typecheck + lint + format:check）与 `pnpm test`（vitest）。提交前
  lefthook 会检查暂存文件的 Prettier 格式并运行 typecheck；commit-msg 运行 commitlint。

## Git 与 CI

- 提交信息遵循 Conventional Commits，**scope 必填**且取模块名（`editor`、`preview`、
  `doc`、`git`、`vault` 等），header ≤ 72 字符：`feat(editor): 表格支持 Tab 导航`。
- 分支：trunk-based，`main` 保持可发布；工作分支 `feat/<scope>-<slug>`、`fix/`、
  `refactor/`、`docs/`，合并用 squash。
- `main` 挂着规则集 `main-protection`：**禁止 force push 与删除**，且 `bypass_actors` 为空——
  管理员也绕不过。要改写历史得先去 Settings → Rules 临时停用，别指望 `--force` 能过。
- 依赖更新按月（`interval: monthly`）成组：npm 四个组（`codemirror` / `solid` /
  `tauri-js` / `tooling`）、cargo 两个组（`tauri` / `rust`）、actions 一个组，**主版本也进组**
  （互相有 peer 约束的包必须同 PR 落地，比如 commitlint 的 cli 与 config）。
  体积敏感的 mermaid / mathlive / katex / markdown-it / highlight.js 不进组，
  逐个看 `pnpm bench:bundle` 的结果。
- CI job：`changes`（判定是不是只动了文档）、`web`（Ubuntu：lint / format / test / build）、
  `rust-lint`（Ubuntu：fmt / clippy / 全部 crate 单测，`talc` 应用壳除外）、`rust-app`
  （Windows：`pnpm build` + 应用壳的 clippy，docs-only PR 跳过）、`licenses`（cargo-deny 与
  `pnpm licenses`，只报告）、`commits`（仅 PR：commitlint）。
- 前端当前没有测试框架；测试写在 Rust crate 内的 `#[cfg(test)]` 模块。
- 由于 `generate_context!` 会嵌入 `dist`，`cargo clippy -p talc` 前必须先 `pnpm build`。

## 常见变更的 checklist

- 新增 IPC 命令：类型化封装 + `requireDesktop()` + Rust 命令 + handler 注册 + i18n 文案。
  笔记索引类命令还要在 `src-tauri/src/index_host.rs` 里接上状态与事件（`notes://index`）。
  从资源管理器打开文件走 `open_files` 队列与 `talc://open-files` 事件，前端在
  `src/app/externalOpen.ts` 接；文件关联的注册表布局有两份实现（Rust 与 NSIS 钩子），
  改 ProgID 或键路径必须两边一起改。
- 新增依赖：许可限 MIT / Apache-2.0 / BSD / ISC，PR 中说明用途，更新锁文件与 `NOTICE.md`。
- 调整布局或状态：确认三种模式各自恢复、各叶分组互不串扰、会话持久化字段兼容
  （旧的两栏会话由 `src/app/modes/restore.ts` 折成布局树）。
- 修改错误路径：保持 `code` 稳定，前端用 `t()` 映射，不要把 `detail` 暴露给用户。

## 已知技术债（不是约定）

- 还有四个文件略超 400 行：`talc-site/src/articles.rs`(464)、`talc-git/src/fast.rs`(443)、
  `talc-site/src/search.rs`(417)、`talc-git/src/diff.rs`(403)。都只超 3–64 行，暂时没有
  清晰的职责接缝，登记在 `tools/line-budget.json` 里只允许变小；等下一次功能改动顺带拆。
- `talc-git` 与 `talc-index::parse` 已经拆完：前者 `{model,exec,status,history,diff_text,branch,write}`，
  后者 `parse/{mod,links,tags}`。

# RFC-0018 · 博客模式 Git 面板重构：对齐 VS Code 源代码管理

- 状态：已实施（M0–M4 主体落地；行级暂存与三方只读冲突对照留作后续）
- 日期：2026-12-23
- 影响面：`src-tauri/crates/talc-git/*`、`src-tauri/src/commands/git.rs`、`src-tauri/src/{lib.rs, git_host.rs(新)}`、
  `src/ipc/git.ts` 与 `src/ipc/bindings/*`、`src/ui/GitPanel.tsx`、`src/ui/git/*`、`src/app/gitState.ts`、
  `src/app/document.ts`、`src/styles/panels.css`、`src/i18n/{zh-CN,en-US}.json`
- 前置阅读：ADR-0003（Git 策略）、ADR-0008（Rust 边界）、ADR-0009（读路径性能）、RFC-0005（模式隔离）

## 0. 结论

当前博客模式的 Git 面板不是"功能少"，而是**基础模型错位 + 流程存在死路 + 状态无单一来源**。重构按四层推进：

1. **修地基**：纠正 `Branch` 模型字段语义（截图中的分支页显示的是提交哈希而非分支名），修复合并冲突无法在界面内完成、首次提交无法取消暂存、丢弃未跟踪目录无效、首次推送必然失败等缺陷。
2. **改信息架构**：侧栏由"变更 / 历史 / 分支"三页签改为一个 VS Code 式的**源代码管理视图**（可折叠分组：合并更改、暂存的更改、更改、暂存、分支、远程、标签），提交框上移到变更列表上方。
3. **补核心能力**：分支全生命周期操作、远端 publish / pull / push / sync / fetch、标签、Stash、进行中操作（merge / rebase / cherry-pick / revert）的继续 / 跳过 / 中止、结构化错误与 Git 输出、提交身份引导、`.git` 变更自动刷新。
4. **新增提交图**：Rust 侧对全部引用做拓扑遍历并计算 lane，按引用指纹缓存快照、偏移分页；前端以全宽视图绘制虚拟滚动列表 + 提交详情，支持提交级操作（建分支、检出、比较、拣选、还原、重置）。

里程碑：M0 地基 → M1 变更与提交 → M2 分支 / 远端 / 标签 → M3 提交图 → M4 进阶（行级暂存、变基等）。M0–M2 完成即可达到 VS Code 变更与分支管理的核心体验，M3 补齐图。

## 1. 现状与根因（基于代码核对）

### 1.1 截图现象的根因

`Branch` 模型里 `name` 是分支名、`short` 是**提交短哈希**（`talc-git/src/fast.rs::branches`、
`branch.rs::branches_cli`）。`BranchTab.tsx` 却把 `branch.short` 当作分支名来显示，并在点击与合并时把它当作引用传入：

| 位置         | 实际行为                                                                     | 后果                                 |
| ------------ | ---------------------------------------------------------------------------- | ------------------------------------ |
| 行标题       | 显示 `branch.short`                                                          | 界面列出的是 `c0e125f` 这类哈希      |
| 点击本地分支 | `gitCheckout(root, branch.short)` → `git checkout <oid>`                     | 进入**分离 HEAD**，不是切换分支      |
| 合并按钮     | `gitMerge(root, branch.short)`                                               | 合并的是该提交而非分支               |
| 合并按钮显隐 | `!branch.current && branch.short !== current`；远程分支 `current` 恒为 false | 远程分支也出现"合并"按钮，且判断恒真 |

结论：分支页的展示与操作对象整体错位，需要先修正模型语义，再谈管理能力。

### 1.2 其他已确认的缺陷

| 问题                   | 代码位置                                                           | 影响                                                                       |
| ---------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| 合并冲突无法收尾       | `ChangesTab.tsx::CommitForm.ready` 要求 `count() > 0`              | 冲突文件全部解决并暂存后列表为空，提交按钮禁用，无法完成合并提交，只能中止 |
| 无 HEAD 时取消暂存失败 | `write.rs::unstage` 用 `git restore --staged`                      | 新仓库首次提交前无法取消暂存                                               |
| 丢弃未跟踪目录无效     | `write.rs::discard` 对 `dir/` 走 `is_file()` 为假                  | 静默无操作                                                                 |
| 丢弃绕过回收站         | 未跟踪文件用 `std::fs::remove_file`                                | 不可恢复；`talc-vault` 已有回收站机制未复用                                |
| 丢弃已暂存文件无效     | 只执行 `git restore --worktree`                                    | 未回到 HEAD，暂存区不变                                                    |
| 首次推送必失败且无解释 | `write.rs::push` 不带 `-u`；失败走 `AppError.detail`               | 新分支推送报"git 失败"，用户看不到 git 的 stderr                           |
| 提交身份缺失无引导     | 无身份检查                                                         | 未配置 `user.name/email` 时提交失败，提示不可行动                          |
| 历史缓存失效条件错误   | `history.rs::log_cached` 仅按 `.git/HEAD` mtime 缓存               | 建分支、fetch、打标签不改变 HEAD，提交上的引用徽章长期陈旧                 |
| 状态存在两份来源       | `app/gitState.ts` 取 `git_status`，面板 `useGit` 取 `git_snapshot` | 每次保存/动作各跑一次 status，两处可能短暂不一致                           |
| 外部 git 操作不可见    | `talc-watch` 明确忽略 `.git`；`gitRev` 只在保存与面板动作时 bump   | 终端里 checkout / fetch / commit 后界面不刷新                              |
| 无仓库发现             | `fast.rs::open` 用 `Repository::open(root)`                        | 库根是仓库子目录时回落 CLI，路径相对仓库根，与界面路径不一致               |
| 引用名未校验           | `checkout` / `create_branch` 直接透传用户输入                      | 以 `-` 开头的输入会被 git 当作选项；非法分支名错误信息不可读               |

### 1.3 能力对照（VS Code 源代码管理核心）

| 能力                                                      | 现状                  | 里程碑 |
| --------------------------------------------------------- | --------------------- | ------ |
| 变更分组（暂存 / 未暂存 / 合并）与逐文件操作              | 部分                  | M1     |
| 全部暂存 / 全部取消暂存 / 全部丢弃                        | 无                    | M1     |
| 块级 / 行级暂存                                           | 无                    | M4     |
| 冲突解决（接受当前 / 传入 / 两者 / 标记已解决）与三方对照 | 仅整文件 ours/theirs  | M1/M4  |
| 提交、amend、提交全部、提交并推送、撤销上次提交           | 仅提交（且语义隐式）  | M1     |
| 提交信息历史                                              | 无                    | M1     |
| 分支树与全生命周期操作                                    | 仅切 / 建 / 合并      | M2     |
| 远端 fetch / pull / push / sync / publish / 强制推送      | 仅 fetch --all + push | M2     |
| 标签（列表 / 创建 / 删除 / 推送）                         | 无                    | M2     |
| Stash（保存 / 含未跟踪 / 应用 / 弹出 / 删除 / 查看）      | 无                    | M1     |
| 提交图（全引用拓扑、lane、分页、筛选）                    | 无（log 只走 HEAD）   | M3     |
| 提交级操作（建分支 / 检出 / 比较 / 拣选 / 还原 / 重置）   | 无                    | M3/M4  |
| 进行中操作的继续 / 跳过 / 中止                            | 仅 merge abort        | M2/M4  |
| 结构化错误、Git 输出、身份引导                            | 无                    | M0     |
| 外部变更自动刷新（`.git` 监听 + 文件监听）                | 无                    | M0     |
| 多仓库 / 子模块 / 工作树 / PR 集成 / LFS / GPG 管理       | 无                    | 非目标 |

## 2. 目标与非目标

**目标**：在博客模式侧栏内完成 VS Code 源代码管理的核心工作流——看变更、选择性暂存、提交、管理分支 / 远端 / 标签 / 暂存、在提交图中理解历史并执行提交级操作；所有失败可解释、可恢复，所有工作区变更与编辑器缓冲、索引、行标保持一致。

**非目标**：多仓库、子模块、linked worktree；托管平台 PR / Issue；GPG 签名与 LFS 管理；完整内联合并编辑器（只做整文件接受与三方只读对照，逐块合并留待后续）；blame / 行内 blame / 单文件历史；内置 HTTPS 凭据输入 UI；笔记模式接入（后续可复用同一 store）。

## 3. 信息架构与交互

### 3.1 侧栏：单一"源代码管理"视图

- **HEAD 条**（顶部固定）：当前分支（分离 HEAD 显示短哈希与警示图标）、`↑ahead ↓behind`、**同步**按钮（拉取后推送）、"…" 菜单（拉取、推送、获取、发布分支、检出到…、创建分支…、合并…、变基…、管理远端、配置提交身份、查看 Git 输出）。
- **折叠分组**（状态持久化）：
  1. **合并更改**：仅存在冲突或进行中操作时出现，含继续 / 跳过 / 中止按钮与冲突文件列表。
  2. **暂存的更改**：组标题行提供"全部取消暂存"。
  3. **更改**：组标题行提供"全部暂存""全部丢弃"；未跟踪文件以 `U` 标记。
  4. **暂存（Stash）**：每项显示序号、消息与相对时间，操作：查看差异、应用、弹出、删除。
  5. **分支**（本地 + 远程分组）、**标签**：见 3.2。
- **文件行**：点击路径在编辑器打开；点击行在现有全宽 Diff 面板查看差异；悬停/常驻操作：暂存或取消暂存、丢弃（二次确认）。重命名显示 `旧 → 新`。
- **提交框**：移到变更列表上方，对齐 VS Code。多行自适应高度，`Enter` 提交、`Shift+Enter` 换行；amend 复选框；主按钮"提交"，分裂菜单：提交 / 提交全部 / 提交并推送 / 提交并同步。空消息或无可提交内容时禁用；草稿按仓库持久化；`↑` / `↓` 在输入框首尾呼出最近 20 条提交信息。未暂存任何内容时按"提交"，提示"暂存全部并提交 / 取消"，不再静默 `add -A`。

### 3.2 分支与引用树

- **本地**：当前分支置顶并高亮，其余按最近提交时间降序；名称按 `/` 折叠成目录节点（`feat/` 下展开 `editor-…`）。
- **远程**：按 remote 分组，默认展开当前分支的追踪远程；隐藏 `*/HEAD` 符号引用。
- **标签**：按名称排序，附注标签与轻量标签有区分图标。
- **行内容**：图标 + 名称 + 上游领先/落后（仅本地，`↑n ↓m`）+ 最后提交相对时间；悬停显示完整信息（最后提交主题、作者、日期、上游全名）。
- **操作入口**：悬停行内按钮 + "…" 菜单（右键同一菜单），操作矩阵见 3.6。
- 分离 HEAD 时顶部单列 `HEAD（分离于 abc1234）` 节点。

### 3.3 提交图（Graph）

- **呈现位置**：全宽视图，复用现有 `DiffSheet` 的全宽浮层容器（标题"提交图"）；宽屏左侧图 + 右侧提交详情，窄屏上下布局。不放进 240px 侧栏。
- **行**：固定行高 24px、lane 列宽 16px，SVG 绘制竖线、弯连线与节点；虚拟滚动，只渲染可视区上下各一屏；lane 颜色取自主题令牌的 10 色序列，按 lane 生命周期保持稳定。lane 上限 16，超出的提交仍列出但折叠连线。
- **工具条**：范围（当前分支 / 全部分支 / 指定分支 / 标签 / 远程）、搜索（对已加载行按主题、作者、哈希过滤）、刷新、获取。
- **行内容**：图列 + 提交主题 + 引用徽章（HEAD、本地分支、远程分支、标签，最多 3 个，其余 `+n`）+ 作者 + 相对时间。
- **未提交更改伪行**：工作区有改动时固定在图顶部，点击显示工作区差异。
- **分页**：首屏 150 行，接近底部自动加载下一页，到底提示"已加载全部"；长历史超过 5000 行时截断并提示按分支筛选。
- **详情区**：元数据、完整提交信息、文件列表与增删行数（复用 `CommitBody`）；点击文件查看该提交下该文件的差异（复用现有 `DiffSheet` 逻辑）。
- **提交操作**：在提交上创建分支、检出（分离 HEAD，二次确认）、比较…、拣选、还原（合并提交需选主线）、重置到此处（soft / mixed / hard，hard 二次确认并列出将丢弃的改动）、复制哈希、复制提交信息。

### 3.4 冲突与进行中操作

- 操作状态由 git 目录推导：`MERGE_HEAD`、`rebase-merge/`、`rebase-apply/`、`CHERRY_PICK_HEAD`、`REVERT_HEAD`。
- 横幅显示"正在变基 main（2/5）"等，按钮：继续 / 跳过 / 中止；变基时同时显示当前提交哈希与主题。
- 冲突文件进入"合并更改"分组：打开文件（编辑器内冲突标记）、采用当前、采用传入、两者都保留、标记为已解决（`git add`）。
- 全部冲突解决并暂存后"继续"可用；提交框在合并状态下允许提交（修复 1.2 死路）。
- M4：冲突文件的三方只读对照（base / ours / theirs），逐块接受后写回工作区。

### 3.5 错误、输出与身份

- **操作结果统一建模**：写操作返回 `GitOutcome`（`Done` / `Conflict` / `Blocked` / `Failed(GitFailure)`），只有基础设施错误（找不到 git、路径非法）才走 `AppError`。
- `GitFailure { code, hint, output }`：`code` 取 `talc_core::codes` 中的稳定标识，前端用 `errors.<code>` 翻译；`hint` 是可选的行动建议；`output` 是 git 原始输出尾部（≤ 8 KB）。
- **与 AGENTS 第 3 条的边界**：`AppError.detail` 仍是开发者诊断、不外显；git 的 stdout/stderr 是用户据此行动的操作结果，作为独立字段随返回值传递，并在"Git 输出"对话框中保留最近 20 次操作。该边界以新 ADR 明确（见第 9 节）。
- **首版错误分类**：`git.not_a_repo`、`git.identity_missing`、`git.auth_failed`、`git.no_upstream`、`git.non_fast_forward`、`git.local_changes`、`git.conflict`、`git.hook_failed`、`git.detached_head`、`git.branch_unmerged`、`git.patch_stale`、`git.operation_in_progress`、`git.remote_missing`、`git.timeout`。
- **身份引导**：提交前检查 `user.name / user.email`，缺失时弹对话框（姓名、邮箱、作用域"仅本仓库 / 全局"），保存后继续提交。
- **网络操作**：fetch / pull / push / sync 走 `talc-job`，可取消，HEAD 条显示旋转指示与进度文本；同一仓库同一时刻只允许一个网络操作。
- **认证失败**：HTTPS 凭据助手在无终端 GUI 中无法交互、SSH passphrase 缺失，统一归为 `git.auth_failed`，提示用户在终端完成一次认证或配置凭据助手 / SSH 密钥；不做内置凭据输入。

### 3.6 操作矩阵

**分支**

| 操作               | 本地 | 远程 | 当前分支 | 备注                                 |
| ------------------ | ---- | ---- | -------- | ------------------------------------ |
| 检出               | ✓    | ✓    | —        | 远程且无同名本地分支时自动建追踪分支 |
| 从此分支创建新分支 | ✓    | ✓    | ✓        | 可选是否立即检出                     |
| 重命名             | ✓    | —    | ✓        |                                      |
| 删除               | ✓    | ✓    | —        | 未合并需二次确认；远程删除单独确认   |
| 合并到当前分支     | ✓    | ✓    | —        | 冲突返回 `Conflict`                  |
| 变基当前分支到此   | ✓    | ✓    | —        | M4                                   |
| 与当前分支比较     | ✓    | ✓    | —        | 显示领先/落后、独有提交、变更文件    |
| 发布 / 推送        | ✓    | —    | ✓        | 无上游时 `-u origin <branch>`        |
| 拉取 / 同步        | ✓    | —    | ✓        | 仅当前分支                           |
| 设置 / 取消上游    | ✓    | —    | ✓        |                                      |
| 在提交图中查看     | ✓    | ✓    | ✓        | 以该引用为范围打开图                 |
| 复制名称           | ✓    | ✓    | ✓        |                                      |

**标签**：检出（分离 HEAD，确认）、从此创建分支、删除本地、推送到远端、删除远端、复制名称。
**Stash**：查看差异、应用、弹出、删除；提交框旁"暂存"菜单：暂存全部、暂存（含未跟踪）。
**变更文件**：打开、打开差异、暂存 / 取消暂存、丢弃（确认）、全部暂存 / 全部取消暂存 / 全部丢弃。
**提交**：见 3.3。

## 4. 后端设计（`talc-git`）

### 4.1 数据模型（Rust 为唯一来源，`#[derive(TS)]` 导出）

- `RepoInfo { root, toplevel, git_dir, detached, branch, upstream, ahead, behind, operation: Option<OperationState>, identity: Option<Identity> }`
- `OperationState { kind: "merge" | "rebase" | "cherry_pick" | "revert", label, step: Option<u32>, total: Option<u32>, head: Option<String> }`
- `RefInfo { full_name, name, kind: "local" | "remote" | "tag", remote_name, target, short_oid, upstream, ahead, behind, is_head, tag_kind, last_commit: { subject, author, time } }`
- `RefSnapshot { head, refs, remotes: Vec<RemoteInfo>, stashes: Vec<StashInfo> }`
- `GraphQuery { scope: GraphScope, offset, limit }`，`GraphScope = All | Head | Branch { name } | Tag { name } | Range { base, head }`
- `GraphPage { rows: Vec<GraphRow>, next_offset: Option<u32>, complete: bool }`
- `GraphRow { commit, lane: u16, color: u8, through: Vec<LaneSpan { lane, color }>, edges: Vec<LaneEdge { to, color }> }`
- `Commit` 保留现有字段；新增 `labels: Vec<RefLabel { name, kind, is_head }>` 随行返回，供图与历史徽章直接使用（`refs` 字符串继续用于提交详情展示）。
- `CompareResult { ahead, behind, merge_base, commits, files }`，`FileStat` 复用现有定义。
- `GitOutcome<T> = Done(T) | Conflict { conflicts, operation } | Blocked { code, hint, files } | Failed(GitFailure)`
- `GitFailure { code, hint, output }`

### 4.2 读路径（libgit2，扩展 ADR-0003 修订）

- `repo_info`：`Repository::discover(root)` 得到 `toplevel` 与 `git_dir`；所有路径相对 `toplevel`，界面路径按前缀换算；库根不是仓库时返回 `git.not_a_repo`（不回落 CLI 猜测）。
- `status`：沿用 `fast::status`；补充操作状态推导。
- `refs`：一次遍历 `refs/heads`、`refs/remotes`、`refs/tags`，计算上游与 ahead/behind（`graph_ahead_behind`）、标签剥离、远程列表与 Stash 列表（`git stash list` 解析或 libgit2 读 `refs/stash` 链）。
- `graph`：见 4.3。
- `compare`：`merge_base` + 区间 revwalk + `diff_tree_to_tree` 的 numstat。
- `commit_detail`：维持 CLI `git show --numstat --summary`（ADR-0009 结论不变）。
- `diff`：沿用现有；新增 base/head 两提交对比以支撑比较视图的文件差异。
- **缓存键修正**：`refs_fingerprint(root)` = HEAD 目标 + 全部引用 `(name, oid)` 的稳定哈希；`log_cached` 与图快照都以它为键，修复 1.2 中的陈旧徽章问题。

### 4.3 提交图算法与缓存

**遍历**：按范围收集 tips（全部：本地分支 + 远程分支 + 标签剥离 + HEAD；单分支：该分支；区间：head 加 `hide(base)`），`revwalk` 排序 `TOPOLOGICAL | TIME`。

**lane 状态机**（增量，状态为 `lanes: Vec<Option<Oid>>` 与颜色）：

1. 若提交 `c` 已在某列 `k`，节点位于 `k`；否则在末尾新开一列（取下一个调色板序号）。
2. 首父：列 `k` 若空闲则复用给首父；若首父已在列 `j`，画 `k → j` 连线并释放 `k`。
3. 其余父（合并）：已在某列则连到该列；否则分配到最近空列或新列。
4. 本行输出：`lane`、`color`、`through`（处理后仍活跃、贯穿到下一行的列）、`edges`（节点到父所在列）。

**缓存**：按 `(root, refs_fingerprint, scope)` 缓存 `GraphSnapshot { rows, lanes 状态, complete }`。首屏算 150 行，`load_more` 在同一快照上增量推进 150 行（上限 5000 行），引用变化整份失效；缓存总量设上界（如 4 份快照）。分页结果与一次算完严格一致。

**复杂度**：`O(N·L)`，`N` 为已展开提交数，`L ≤ 16`；600 提交的博客仓库在微秒到毫秒级。

**单测**：线性、双分支、合并、章鱼合并、交叉合并、孤立根、初始提交、lane 回收与颜色稳定、分页续算与全量一致。

### 4.4 写路径（系统 git，保持 ADR-0003 修订）

- **输入校验**：分支 / 标签 / 远程名拒绝 `-` 开头并校验 ref 格式；路径必须是仓库相对路径且不含 `..`。
- **提交**：`git commit -m`；支持 `--amend`；提交前暂存策略显式（仅暂存 / 全部 / 指定路径）；空暂存区且非 amend 返回 `Blocked` 由界面确认。提交前检查身份，缺失返回 `Failed(git.identity_missing)`。
- **检出**：先由前端 flush 编辑器脏缓冲；工作区有会冲突的改动时返回 `Blocked(git.local_changes, files)`，界面提供"暂存并切换 / 取消"；远程分支且无同名本地分支 → `checkout -b <name> --track <remote>/<name>`。
- **分支**：创建（可选起点、可选立即检出）、重命名、删除（`-d`，未合并先 `Blocked(git.branch_unmerged)` 由界面确认后 `-D`）、设置 / 取消上游。
- **远端**：推送（无上游自动 `-u origin <branch>`；非快进返回 `Failed(git.non_fast_forward)`，界面提供"先拉取"与显式"强制推送 `--force-with-lease`"）、拉取（策略 `merge | rebase | ff-only`，分叉且未指定策略时返回 `Blocked` 让用户选择）、同步 = 拉取后推送、获取（可指定 remote、可 prune）、远端增删。
- **标签**：创建（轻量 / 附注）、删除本地 / 远程、推送。
- **暂存**：`stash push`（可选含未跟踪、带消息）、apply / pop / drop、查看差异。
- **进行中操作**：merge / rebase / cherry-pick / revert 及 continue / abort / skip；continue 使用 `-c core.editor=true` 避免交互编辑器；冲突返回 `Conflict` 而非错误。
- **重置**：soft / mixed / hard，hard 由界面二次确认后执行。
- **丢弃**：语义统一为"恢复到 HEAD"——`git checkout HEAD -- <path>`（无 HEAD 时 `git rm --cached` 并移入回收站）；未跟踪文件与目录走 `talc-vault` 回收站，不再 `remove_file`。
- **块 / 行级暂存（M4）**：Rust 按请求的文件与 hunk / 行范围**重新计算当前 diff** 并生成最小补丁，`git apply --cached` 暂存、`-R` 取消暂存；锚点失效返回 `Failed(git.patch_stale)`，界面刷新 diff。未跟踪与二进制文件只支持整文件。
- **串行化**：每仓库一个操作队列，写操作串行执行；读操作不加锁；网络操作走 `talc-job`，可取消，取消即终止子进程。

### 4.5 事件与刷新

- 新增 `talc-git::watch`（复用 workspace 已锁定的 `notify`）：递归监听 `<git_dir>`，排除 `objects/` 与 `*.lock`；去抖 200 ms。`src-tauri/src/git_host.rs`（仿 `index_host.rs`）在博客根变化时启停监听并发出 `git://changed { root }`。
- 前端 `gitStore` 刷新规则：

| 触发源                     | 刷新内容                         | 去抖   |
| -------------------------- | -------------------------------- | ------ |
| `gitRev`（保存、面板动作） | status + refs                    | 80 ms  |
| `fsRev`（库文件监听）      | status                           | 300 ms |
| `git://changed`            | status + refs，图快照失效        | 200 ms |
| 窗口重新获得焦点           | status + refs（距上次 > 5 s 时） | —      |
| 手动刷新 / 同步完成后      | status + refs                    | —      |

- 同一时刻只允许一个刷新在途，排队合并（沿用现有 inFlight / queued 模式）；面板不再调用 `git_snapshot` 独立取数，与页脚、文章库共用 store。

### 4.6 模块拆分与行数预算

`talc-git/src` 调整为（每文件 ≤ 400 行）：

- `repo.rs`：仓库发现、`repo_info`、引用指纹
- `refs.rs`：引用、远程、标签、Stash 列表
- `graph/{mod.rs, lanes.rs, cache.rs}`：查询、lane 状态机、快照缓存
- `ops/{mod.rs, checkout.rs, branch.rs, remote.rs, merge.rs, rebase.rs, commit.rs, reset.rs, stash.rs, tag.rs, conflict.rs}`
- `partial.rs`：块 / 行级补丁
- `watch.rs`：git 目录监听
- `outcome.rs`：`GitOutcome`、`GitFailure`、stderr 分类
- `fast.rs`：只保留 status / log / diff 的 libgit2 实现并拆到 400 行以内，顺带清掉允许清单条目

命令层 `commands/git.rs` 超过 400 行时拆为 `commands/git/{mod.rs, query.rs, write.rs, remote.rs}`。所有新命令按 AGENTS 第 2 条补齐：`src/ipc/git.ts` 包装（首行 `requireDesktop`）、`generate_handler!` 注册、`pnpm gen:bindings`、`pnpm gen:codes`。

## 5. 前端设计

### 5.1 状态与动作

- `src/app/gitState.ts` 升级为仓库 store：`{ root, status, refs, refreshing, outputLog }`，导出只读访问器与刷新函数；graph 状态留在 `ui/git/graph/` 内，按 `(root, scope, refs_fingerprint)` 缓存。
- `actions.ts`：每个动作 = 前置（flush 编辑器脏标签）→ 调用 IPC → 处理 `GitOutcome`（成功 toast / 冲突横幅 / `Blocked` 对话框 / `Failed` 输出与提示）→ 触发刷新。
- 操作可用性由纯函数 `can(action, state)` 决定：分离 HEAD 不能发布；无上游不能拉取；进行中操作禁止检出；未合并分支删除需确认等。
- 现有 `useGit.ts` 拆为 `store/queries.ts` + `store/refresh.ts` + `actions.ts`，去掉 `createFeed` 与 `createBranches` 的局部副本。

### 5.2 组件结构（每个 ≤ 300 行）

```
src/ui/GitPanel.tsx        // 侧栏外壳：HEAD 条 + 折叠分组 + 菜单
src/ui/git/changes/        // ChangesSection, ChangeRow, CommitBox, MergeBar
src/ui/git/refs/           // RefTree, RefRow, RefMenu, dialogs（创建/重命名/删除/比较）
src/ui/git/graph/          // GraphView, GraphCanvas, graphGeometry.ts, GraphFilters, CommitPane
src/ui/git/diff/           // 现有 DiffView/DiffBody/diffModel 迁入 + 块操作
src/ui/git/ops/            // OperationBanner, OutputDialog, IdentityDialog
src/ui/git/store/          // repoStore.ts, actions.ts, queries.ts, refresh.ts
src/ui/git/model/          // 纯函数：refTree.ts, actionMatrix.ts, relativeTime.ts
src/ui/git/mock/           // 浏览器模式内存仓库
```

`graphGeometry.ts` 把 `GraphRow[]` 映射为 SVG 路径（贯穿竖线、直连、弯连、节点），纯函数并有单测。

### 5.3 编辑器与工作区协同

- `document.ts` 增加 `flushDirtyTabs()`：保存当前模式全部脏标签，任一失败则中止 Git 操作。
- 工作区变更类操作（检出、合并、变基、拉取、重置、Stash 弹出、丢弃）执行前先 flush；执行后按结果中的 `changed` 路径重载干净标签（复用 `reloadDoc` 与 hydrate 逻辑），脏标签走既有 `judgeDisk` 冲突条，不静默覆盖。
- 操作后同时 bump `gitRev` 与 `fsRev`，编辑器行标基线随 `gitRev` 刷新。
- 分支切换造成大量文件变化时，验收需检查 600 篇规模下索引与标签页的恢复时间；必要时在检出结果上触发一次索引对账。

### 5.4 浏览器模式

- `pnpm dev` 下由 `ui/git/mock/` 提供内存仓库（预置分叉、合并、冲突、标签、暂存与未提交更改），store 按 `isDesktop` 选择适配器；`src/ipc/git.ts` 保持"首行 `requireDesktop`"约定不变。
- mock 仓库同时服务于 UI 开发与 Vitest 纯函数 / 组件测试。

### 5.5 i18n 与可访问性

- 新增文案全部进 `zh-CN.json` / `en-US.json`，`errors.<code>` 覆盖全部新增错误码。
- 操作入口同时提供悬停按钮与 "…" 菜单（键盘可达）；破坏性操作统一二次确认；树与图支持方向键移动、`Enter` 打开。

## 6. 里程碑与验收

### M0 地基（修复 + 单一状态 + 事件）

范围：修正分支模型与分支页显示 / 操作对象；修复合并冲突无法完成、无 HEAD 取消暂存、丢弃目录 / 回收站 / 已暂存文件、推送自动设置上游、`log_cached` 引用指纹；引入仓库 store 单一来源、`git://changed` 监听、`GitOutcome` / `GitFailure` 与输出对话框、身份引导。

验收：截图场景显示真实分支名且点击切换的是分支；新仓库首次推送成功；终端 checkout / commit 后面板 1 s 内刷新；所有失败都能看到原因与输出。

### M1 变更与提交

范围：侧栏折叠分组；提交框上移 + amend + 提交菜单 + 历史消息；全部暂存 / 取消 / 丢弃；冲突横幅与整文件接受；Stash 全套。

验收：对照 VS Code 变更区逐项通过；解决冲突后可在界面内完成合并提交；丢弃未跟踪目录进入回收站。

### M2 分支、远端、标签

范围：引用树与操作矩阵、比较视图；发布 / 拉取 / 推送 / 同步 / 获取；远端增删；标签增删推。

验收：空仓库从零完成"建分支 → 提交 → 发布 → 切分支 → 合并 → 删分支 → 打标签并推送"全程无需终端。

### M3 提交图

范围：graph 后端、缓存、分页；`GraphView` 与提交详情；提交级操作（建分支 / 检出 / 比较 / 拣选 / 还原 / 重置）；未提交伪行；范围筛选与搜索。

验收：多分支合并历史的拓扑与 `git log --graph --all` 一致；600 提交仓库首屏 < 100 ms；分页续算与一次算完结果一致。

### M4 进阶

范围：块 / 行级暂存；变基、拣选、还原、重置及 continue / abort / skip；三方只读对照；可选 reflog 恢复。

验收：merge / rebase / cherry-pick 三类冲突均可在界面内完成或中止，无需终端。

## 7. 风险与取舍

- **libgit2 与 git 语义差**：过滤器（autocrlf、smudge/clean）、LFS、未跟踪目录展开。写路径坚持 CLI；新增读路径（refs、graph、compare）与现有一样补对照测试；未跟踪目录展开策略变化须同步改 UI。
- **长历史性能**：快照缓存设总量与行数上限，超限按范围筛选；图虚拟滚动，行绘制只做路径拼接。
- **侧栏宽度**：分支深路径与操作按钮拥挤——名称截断 + 悬停全名 + 操作收进 "…" 菜单；图放全宽。
- **数据安全**：丢弃、删除分支、硬重置、强制推送均二次确认；未跟踪文件走回收站；工作区变更前 flush 失败即中止。
- **兼容性**：移除 `Branch` / `Snapshot` 旧类型前重新生成绑定并跑 `pnpm check`；`git_snapshot` 在 M0 之后可删除。
- **范围控制**：完整合并编辑器、凭据输入 UI、多仓库明确不做。

## 8. 待确认决策

| #   | 议题                                   | 选项                                                             | 建议                         |
| --- | -------------------------------------- | ---------------------------------------------------------------- | ---------------------------- |
| 1   | 提交图位置                             | 全宽浮层（复用 DiffSheet 容器）/ 布局树独立标签页 / 侧栏内嵌窄图 | 全宽浮层，后续可演进为标签页 |
| 2   | 变基、拣选、还原、重置是否纳入核心     | 纳入（M4）/ 仅合并                                               | 纳入，放 M4                  |
| 3   | Stash 是否核心                         | 是（M1）/ 后续                                                   | 是                           |
| 4   | 自动获取（类似 VS Code 默认每 3 分钟） | 开启 / 关闭                                                      | 默认关闭，手动同步           |
| 5   | 是否展示 git 原始输出                  | 是（独立字段 + 输出对话框）/ 否                                  | 是，并新增 ADR 明确边界      |
| 6   | 标签与远端管理深度                     | 完整增删改 / 只读列表 + 推送                                     | 标签完整，远端增删放 M2 末尾 |
| 7   | 提交框位置                             | 上移（对齐 VS Code）/ 保持底部                                   | 上移                         |
| 8   | 是否提供"撤销上次提交"                 | 是（`reset --soft HEAD~1`）/ 否                                  | 是，放 M1                    |

## 9. 对现有 ADR 与约定的影响

- **ADR-0003 / ADR-0009**：读路径 libgit2 扩展到 refs / graph / compare；写与网络操作仍走 CLI；`log_cached` 缓存键改为引用指纹；`update_index(false)` 约束继续适用于所有新增读路径。
- **ADR-0008**：图数据遍历与 lane 计算在 Rust；前端只绘制与处理已加载行的交互，符合"批量扫描留 Rust、每帧路径留 TS"。
- **新增 ADR（拟 0020）**：Git 操作结果模型与用户可见输出边界——`GitOutcome` / `GitFailure` 与 `AppError.detail` 的分工，git 原始输出作为操作结果的一部分展示。
- **AGENTS.md**：更新 `talc-git` 模块清单、`git://changed` 事件、git 仓库 store 单一来源与新增错误码流程。

## 10. 实施记录（2026-12-23）

实现与本文的差异与补充：

1. **仓库发现**：读路径统一用 `Repository::discover`，`Workspace` 记录库根相对仓库根的前缀。
   对外路径一律是库相对路径；status / diff / baseline / stage / discard / resolve / commit_detail /
   compare / stash diff 都做前缀换算，嵌套库根下未跟踪目录展开到文件级。库外改动不进面板。
2. **信息架构**：侧栏保留三页签——**变更**（提交框 + 合并/暂存/更改 + Stash）、**分支**（引用树 +
   新建分支）、**提交图**；提交图除侧栏紧凑列表外，还可通过「在标签页打开」成为布局树里的虚拟标签页
   （`VirtualKind = "graph"`，`EditorSurface` 分派），标签页形态带右侧提交详情与文件列表。
3. **提交图**：lane 状态机在 Rust（`graph/lanes.rs`）；贯穿列只画处理前已活跃的列，新分配的合并父列
   只画连线，避免本行上方凭空出现竖线。前端几何计算在 `ui/git/graphGeometry.ts`（有单测）。
   引用徽章：HEAD 为强调色药丸，本地/远程/标签带图标与区分底色，对齐 VS Code 的提交图样式。
4. **块级暂存**：实现 hunk 级暂存 / 取消暂存（`partial.rs`，`git apply --cached [-R]`，补丁由 Rust
   现算；失效返回 `git.patch_stale` 并刷新差异）。**行级选择未做**。
5. **冲突与操作**：merge / rebase / cherry-pick / revert 的 continue / abort / skip 已接入；冲突文件
   支持 ours / theirs / both / mark；**三方只读对照视图未做**。
6. **错误模型**：落地为 ADR-0020（`GitOutcome` 作为返回值，`AppError` 只留基础设施错误）。
7. **测试**：`talc-git` 77 个测试（lane、图分页与缓存、嵌套库根、暂存/丢弃/提交/分支/冲突收尾、
   块级暂存、rebase 冲突中止）；前端 Vitest 60 个文件 539+ 用例（含 `graphGeometry`）。
8. **样式棘轮**：新增 Git 面板样式集中在 `src/styles/git.css`，清理了 `panels.css` 中失效的旧 Git
   样式；`tools/style-baseline.json` 按仓库历史做法更新（类名 816 / 声明 5636，圆角等硬指标下降）。

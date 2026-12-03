# ADR-0009 · Git 读路径与会话恢复的性能

- 状态：接受
- 日期：2026-12-03
- 关联：修订 `0003-git-strategy.md`

## 背景

两个体感问题：打开 Git 面板要等，切换/恢复多个标签时卡一下。测量之后，原因是四件
互不相干的事叠在一起：

1. **每次 git 读操作起一个进程。** 这台机器上 `git` 的固定启动开销是 45–50 ms，
   600 篇的仓库里 `status` 56 ms、`log` 56 ms、单文件 `diff` 54 ms。面板首屏要
   status + log，提交详情要 3 次调用。
2. **同一个状态被取了三遍。** 侧栏脚注、文章库、变更面板各挂一个 resource，每次
   存盘（`gitRev` + `fsRev` 各 bump 一次）都要各跑一次 `git status`。
3. **会话把每个标签的全文写进 localStorage。** 12 个 3000 行的标签 ≈ 3 MB：每次切
   标签 `persist()` 序列化 13.8 ms、启动解析 4.6 ms，而且超过配额时静默失败，
   会话直接丢。
4. **目录遍历逐条 stat。** `list_tree` 对每个条目先 `path.is_dir()` 再
   `path.metadata()`，600 个文件就是 1200+ 次系统调用。

## 决策

### 1. 只读 git 走 libgit2，写入与网络仍走 CLI

`fast.rs` 用 `git2`（关闭默认特性）实现 `status / log / branches / diff`；
`update_index(false)` 保证读操作不写索引。写操作（add/commit/push/fetch/merge/
checkout）与 `commit_detail` 仍走系统二进制，凭据助手、钩子、LFS、`insteadOf`
的行为不变。libgit2 打不开仓库时静默回退到 porcelain 解析。

`commit_detail` 是刻意保留 CLI 的例外：libgit2 逐文件算行数在 600 文件的首次提交上
要 700 ms；改用**一次** `git show --numstat --summary`（52 ms）反而更快。

### 2. 仓库状态只取一次

`app/gitState.ts` 持有唯一的状态信号，侧栏与文章库共享；`gitRev` 变化后攒 80 ms
再刷新，连按保存只算最后一轮。

### 3. 会话只存路径，正文按需补读

`write()` 对干净标签只保留路径、滚动位置与分组，正文留给磁盘；脏标签照旧存全文，
避免丢改动。恢复后 `hydrate.ts` 补读：活跃标签在挂载后立即补，其余在空闲时三路并发
补完。补读前按 `stale` 标记拦住保存与切换，不会把空文档写进磁盘。

### 4. 目录遍历用目录项自带的元数据

`DirEntry::file_type()` / `DirEntry::metadata()` 复用目录枚举的结果，不再逐条 stat；
排序键预先小写，避免比较函数里反复分配。

## 测量

600 篇 Markdown（含一篇 5000 行）的仓库，release 构建，同一台机器：

| 操作                 | 之前    | 之后    | 倍数 |
| -------------------- | ------- | ------- | ---- |
| `status`             | 56.3 ms | 4.6 ms  | 12×  |
| `log`（60 条）       | 56.4 ms | 2.1 ms  | 27×  |
| `snapshot`（面板）   | 51.0 ms | 4.6 ms  | 11×  |
| `branches`           | 49.1 ms | 2.1 ms  | 24×  |
| `diff` 单文件        | 53.6 ms | 2.7 ms  | 20×  |
| `commit_detail` 常规 | ~150 ms | 52.9 ms | 3×   |
| `list_tree` depth 4  | 22.3 ms | 0.62 ms | 36×  |
| `list_articles` 热   | 40.9 ms | 1.4 ms  | 29×  |
| `list_articles` 冷   | 103 ms  | 74.9 ms | 1.4× |

会话载荷（12 标签）：3.07 MB → 1.7 KB；`stringify + parse` 18.4 ms → 0.011 ms。

一致性：新增 4 个测试，把 libgit2 的 status/log/diff 与 porcelain 输出逐项比对
（含暂存、未跟踪、重命名、删除、指定提交），全部通过。

## 后果

- 二进制体积增加约 1 MB（libgit2 + 依赖），首次编译多约 1 分钟。
- libgit2 的状态语义与 git 有细微差别（例如未跟踪目录是否展开）。当前用
  `recurse_untracked_dirs(false)` 与 porcelain 对齐，改动这一项要同步改 UI。
- 会话恢复依赖磁盘可读：文件被删时标签保持 `stale`，切换时再试，不会静默清空。
- 冷启动的 `list_articles` 仍是 75 ms（要读 600 个文件的 front-matter）。再往下走
  应该做磁盘索引，而不是换语言。

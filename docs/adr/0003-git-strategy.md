# ADR-0003 · Git 走系统二进制而不是 libgit2

- 状态：接受，2026-12-03 修订（读路径改走 libgit2）
- 日期：2026-11-30
- 修订：RFC-0002 曾计划"读路径 gix、写路径 CLI"，本记录把读写统一到 CLI。

## 背景

`git2`（libgit2 绑定）能提供完整 API，但需要 C 工具链，且与用户环境存在语义差；
`gix`（gitoxide）纯 Rust、读性能好，但写路径与凭证处理仍在演进。

真正的分界线不在性能，而在**兼容性**：一个博客仓库可能用到 credential helper、
SSH agent、`includeIf`、`insteadOf`、LFS、`pre-commit` 钩子。这些是 `git` 二进制
的领域，任何重实现都会在某台机器上失效。

## 决策

所有 Git 操作通过 `git -C <root> <args>` 子进程执行。

- `status --porcelain=v1 -b` 解析分支与变更，一次调用拿全。
- `commit` 先 `add -A` 再 `commit -m`。
- `push` 直接调用，凭证交给系统。
- Windows 上用 `CREATE_NO_WINDOW` 抑制控制台闪窗。

## 后果

- **正向**：行为与用户在终端里完全一致；零额外依赖；编译时间不受影响。
- **负向**：每次调用有 ~10–30 ms 进程启动开销。因此界面只在打开面板、提交后、
  保存后刷新，不做轮询。
- **负向**：依赖用户安装 git。缺失时返回 `git.missing`，面板降级为只读提示。

## 何时重新评估

若出现需要**实时**状态（文件监听驱动的行级 blame、增量 diff），进程启动开销会成为
瓶颈，此时把只读路径换成 `gix`，写路径保持 CLI。

## 修订 · 2026-12-03

"实时状态"的条件已经出现：变更面板每次存盘都要刷新，侧栏还要显示变更数，实测
单次 `git status` 在这台机器上 56 ms（进程启动 45–50 ms，几乎全是固定开销）。
据此把**只读**路径改走 libgit2（`git2` crate，关闭默认特性、不引入 TLS/SSH），
写与网络操作仍然全部走系统二进制——上面"兼容性"的论证对这些操作依然成立。

- `status / log / branches / diff`：libgit2 进程内完成，见 `fast.rs`。
  libgit2 打不开仓库时静默回退到原来的 porcelain 解析。
- `commit_detail`：仍是 CLI，但合成**一次** `git show --numstat --summary`。
  libgit2 逐文件算行数在 600 文件的首次提交上要 700 ms，比 git 的 numstat 慢一个量级。
- 写入类（add / commit / push / fetch / merge / checkout）不变。

实测与取舍见 `0009-git-read-path.md`。

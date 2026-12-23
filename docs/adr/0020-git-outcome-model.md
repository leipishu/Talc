# ADR-0020 · Git 写操作的结果模型与用户可见输出

- 状态：接受
- 日期：2026-12-23
- 关联：ADR-0003（Git 策略）、ADR-0009（读路径性能）、RFC-0018（Git 面板重构）

## 背景

AGENTS.md 第 3 条要求 `AppError { code, detail }` 的 `detail` 是开发者诊断、永不直接展示给用户，
前端只按 `code` 查 `errors.<code>` 文案。这条规则对文件读写、索引等内部错误成立，但对 Git 不成立：

- Git 的失败原因几乎都在 stderr 里（非快进、未设上游、钩子拒绝、身份缺失、认证失败……），
  把这些文本塞进 `detail` 藏起来，界面只剩"Git 操作失败"，用户无从行动。
- 冲突、前置条件不满足（工作区有改动会挡住切分支、分支未合并、暂存区为空）不是"错误"，
  而是需要界面弹出选择或引导的正常结果。

## 决策

1. `AppError` 只用于基础设施错误（找不到 git、路径非法、仓库打不开）。`detail` 继续不外显。
2. 写操作统一返回 `GitOutcome`（`kind`：`done` / `conflict` / `blocked` / `failed`）：
   - `done`：`message` 为 git 摘要，`changed` 为受影响文件（库相对路径，供编辑器重载）；
   - `conflict`：`conflicts` 为冲突文件，`operation` 为当前进行中操作状态；
   - `blocked`：`code` 为稳定错误码，`hint` 为文案键（`git.hint*`），`files` 为相关文件；
   - `failed`：`code` 为按 stderr 分类后的稳定错误码，`output` 为 git 原始输出尾部（≤ 8 KB）。
3. 新增错误码进 `talc_core::codes`，前端文案进 `errors.<code>`，提示进 `git.hint*`。
4. 前端 `outcome.ts` 统一收尾：成功 toast、冲突提示、受阻提示、失败提示；失败与受阻记入
   「Git 输出」对话框（内存保留最近 20 次操作），用户可查看 git 原文。
5. 动作层把 `blocked` 转成具体交互：`git.local_changes` → 询问「暂存并切换」；`git.nothing_to_commit`
   → 询问「暂存全部并提交」；`git.branch_unmerged` → 确认强制删除；`git.non_fast_forward` → 确认强制推送。

## 后果

- 用户可见的 git 失败都有可行动的解释，且能展开原始输出；`AppError.detail` 不外显的原则不变。
- 命令层签名统一为 `Result<GitOutcome>`；前端不再从异常里猜错误类型。
- 新增写操作必须返回 `GitOutcome` 并补齐错误码文案，否则 `pnpm check:codes` 会拦下。

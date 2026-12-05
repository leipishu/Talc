# 参与贡献

感谢你改进 Talc。本文件说明如何把改动顺利送进仓库；架构细节与 AI 代理约定见
[AGENTS.md](AGENTS.md)，许可证见 [LICENSE](LICENSE) 与 [NOTICE.md](NOTICE.md)。

## 开发环境

| 要求     | 版本                                                            |
| -------- | --------------------------------------------------------------- |
| Node.js  | ≥ 20（CI 使用 22）                                              |
| pnpm     | 与 `pnpm-lock.yaml` 配套                                        |
| Rust     | stable，≥ 1.80（见 `rust-toolchain.toml`，含 rustfmt / clippy） |
| 桌面构建 | Tauri 2 的原生依赖（Windows 上需 WebView2 与 MSVC 工具链）      |

首次设置：

```bash
pnpm install
```

## 日常命令

```bash
pnpm dev            # 浏览器开发，http://localhost:5183，使用内存样例数据
pnpm tauri dev      # 桌面开发，含 Rust 侧与真实文件/Git 操作
pnpm typecheck      # TypeScript 类型检查
pnpm lint           # ESLint
pnpm format         # Prettier 写入
pnpm format:check   # Prettier 检查
pnpm check          # typecheck + lint + format:check
pnpm build          # 类型检查 + 前端构建，产物在 dist/
pnpm tauri          # Tauri CLI 透传
```

Rust 侧：

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test -p talc-core -p talc-md -p talc-vault -p talc-site
cargo check -p talc          # 先执行 pnpm build，命令会嵌入 dist/
```

调试 URL 参数（浏览器开发时有用）：`?route=blog|notes|simple`、`?theme=dark|light|sepia`、
`?lang=zh-CN|en-US`；桌面版还可用 `?vault=<路径>` 直接挂载真实仓库。

## 代码放在哪里

- 界面与每次按键都会走到的逻辑放在 `src/`；文件、进程、批量扫描放在
  `src-tauri/crates/`；`src/ipc/` 是两侧唯一的调用边界。
- 不要在组件里直接调用 `invoke`。新命令要同时补上类型化封装、Rust 命令和 handler 注册。
- 三种模式（blog / notes / simple）各自持有会话状态，切走再切回应原样恢复。新增全局
  状态前先确认它确实需要跨模式共享。
- 用户可见文案通过 `t("key")` 获取；先在 `zh-CN.json` 加键，再补齐 `en-US.json`。

## 提交前自检

1. `pnpm check` 通过。
2. `cargo fmt --all -- --check` 与 `cargo clippy --workspace --all-targets -- -D warnings` 通过。
3. 改到 crate 时运行对应的 `cargo test -p <crate>`；前端目前没有自动化测试，请手动验证
   受影响的模式与视图。
4. 新增依赖时确认许可证属于 MIT / Apache-2.0 / BSD / ISC，并在 PR 中说明用途；同步更新
   [NOTICE.md](NOTICE.md)。
5. 不要提交 `node_modules/`、`dist/`、`target/` 或本地日志。

lefthook 会在 `pre-commit` 检查暂存文件的格式并跑 typecheck，在 `commit-msg` 跑 commitlint。

## 提交与分支

- Conventional Commits，**scope 必填**，header ≤ 72 字符：

  ```text
  feat(editor): 表格 Widget 支持 Tab 导航
  fix(preview): 修正滚动同步在折叠块处回环
  perf(doc): 属性写回改为最小 splice
  ```

- 主干为 `main`，保持可发布。工作分支使用 `feat/<scope>-<slug>`、`fix/`、
  `refactor/`、`docs/`，尽量短命，合并采用 squash。
- PR 中写明动机、验证方式、是否影响三种模式或跨进程边界。CI 会跑前端检查与构建、
  Rust 格式 / clippy / 单测、以及 commitlint。

## Issue 与标签

提 Issue 时选择对应模板：缺陷、功能请求、改进与维护、提问。模板会自动打上类型与
`待分类 | triage` 标签。标签统一采用「中文 | English」命名，描述为英文，按类型、状态、
优先级、模块和贡献五个维度分类；新增标签时沿用同一格式。

issue 关闭后由 `.github/workflows/issue-labels.yml` 自动收尾（逻辑在
`.github/scripts/issue-labels.cjs`），按关闭原因落一个结案标签：

- Completed → `已完成 | done`
- Not planned → `不计划 | wontfix`
- Duplicate → `重复 | duplicate`
- 关闭前已手工打上 `无效 | invalid` 时以它为准，不再另加标签

同时移除全部状态标签（待分类、已确认、进行中、已阻塞、待复审、已完成）与优先级标签，
保留类型、模块、贡献标签。重开时反向清掉结案标签，没有状态标签则补回
`已确认 | confirmed`。标签改名或新增档位后，同步更新脚本里的常量。

## 文档

架构决策放在 `docs/adr/`，探索性方案放在 `docs/rfc/`，编号沿用现有序列。文档描述意图，
代码才是当前事实；发现两者冲突时，以代码为准并修正文档。

## 许可

Talc 采用 MIT / Apache-2.0 双许可，你可以任选其一。除非你明确声明其他条款，提交即表示
同意你的贡献按同样的双许可发布。第三方组件与分发义务见 [NOTICE.md](NOTICE.md)。

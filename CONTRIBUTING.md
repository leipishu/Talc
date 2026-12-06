# 贡献指南

## 环境

- Windows 10/11（GPUI 桌面壳用 DirectX 后端，只能在 Windows 上编译运行）。
- Rust 1.100.0：`rust-toolchain.toml` 已固定，rustup 会自动安装。
- 不再需要 Node.js / pnpm / Tauri CLI：前端与 Tauri 壳已下线。

## 常用命令

```powershell
cargo run -p talc-desktop                    # 运行 GPUI 应用
cargo test --workspace                       # 全部单测
cargo fmt --all -- --check                   # 格式
cargo clippy --workspace --exclude talc-desktop --all-targets -- -D warnings
cargo clippy -p talc-desktop --all-targets -- -D warnings
```

本机注意：工作树路径过深时 MSVC 可能报 `D8050`（编译 libgit2 的 C 源失败），把
`CARGO_TARGET_DIR` 指到短路径即可，例如 `$env:CARGO_TARGET_DIR='D:\talc-target'`。

## 改代码前

1. 读 [`AGENTS.md`](AGENTS.md) 的架构约束：状态层不做 I/O、颜色只走 `theme.rs`、图标是仓库资产、
   GPUI 的 `deferred` / `stop_propagation` 用法、依赖锁定。
2. 纯逻辑（迁移、裁剪、排序、校验）放 `talc-app` 或对应 crate 并补单测；面板状态放
   `crates/talc-desktop` 的 `Workspace`（GPUI `Entity`）。
3. 涉及界面的改动，用 `tools/shot.ps1` 截一张改动后的图，与旧图对比，把差异写进
   [`docs/visual-diff.md`](docs/visual-diff.md)。

## 提交与分支

- 分支：从 `gpui-rewrite` 切 `gpui/p3-*`、`gpui/p3d-*` 这类阶段分支；`main` 只保留可发布版本。
- 提交信息遵循 Conventional Commits，**scope 必填**（`desktop`、`app`、`index`、`vault`、`git` 等），
  header ≤ 72 字符，例如 `feat(desktop): 历史版本对话框`。
- 合并用 squash；阶段 PR 标题带阶段编号（`[P3d-*]`）。

## CI

- `rust`（Ubuntu）：fmt、clippy（排除桌面壳）、可移植 crate 单测。
- `desktop`（Windows）：`talc-desktop` 的 clippy 与单测。
- `licenses`：cargo-deny，当前只报告。

## 文档

架构决策放 `docs/adr/`，探索性方案放 `docs/rfc/`；组件映射与视觉差异放
`docs/ui-component-map.md`、`docs/visual-diff.md`。文档描述意图，代码是事实源，漂移时顺手修正。

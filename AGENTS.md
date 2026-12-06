# AGENTS.md · Talc 工作约定

事实源优先级：**代码与配置 > `docs/` > `README.md`**。文档记录意图；冲突时以代码为准，并在改动中顺手修正漂移。

## 项目形态

- 纯 Rust 桌面应用：**GPUI 渲染，无 WebView、无 Tauri**。
- 前端（SolidJS/TypeScript/Vite）与 Tauri 壳已在 P3d 下线；旧实现只保留在 `main` 分支与备份里。
- 主分支 `main` 保持可发布；GPUI 重写在 `gpui-rewrite` 上推进，阶段 PR 以它为基线。
- 工具链固定 `1.100.0`（`rust-toolchain.toml`）：`gpui-kit` 锁定的 GPUI 快照要求该版本以上。

## 目录职责

| 路径                | 职责                                                                   |
| ------------------- | ---------------------------------------------------------------------- |
| `crates/talc-desktop` | GPUI 应用：窗口、外壳、面板、主题令牌（`theme.rs`）、图标资源与截图工具入口 |
| `crates/talc-app`   | 与界面壳无关的状态层：布局树、会话、设置、偏好、面板排序（P2 下沉）      |
| `crates/talc-index` | 笔记索引：解析、链接、查询、替换、改名联动、图谱                         |
| `crates/talc-vault` | 文件树、读写、回收站、附件、快照（`.talc/snapshots`）                    |
| `crates/talc-watch` | 库级文件监听与防抖                                                      |
| `crates/talc-git`   | Git 状态、日志、diff、分支与写操作                                       |
| `crates/talc-site`  | 站点识别、文章库、发布检查                                               |
| `crates/talc-md`    | front-matter 与 Markdown 渲染（站点发布用）                              |
| `crates/talc-core`  | `AppError`、路径规范化等共享原语                                         |
| `docs/`             | ADR、RFC、迁移记录、组件映射与视觉差异台账                               |

## 不可绕过的架构约束

1. **模式隔离。** 每个模式拥有一份会话状态；标签按窗格分组。不要引入跨模式的共享可变状态。
2. **状态层不做 I/O。** `talc-app` 只放纯规则（迁移、裁剪、排序、校验），读盘写盘在 `talc-*` crate 或界面层完成。
3. **主题只走令牌。** 颜色、间距、圆角、字号、阴影一律取自 `theme.rs`；组件里不写色值或魔法像素。新增语义色先进 `theme.rs` 的 `Colors`，再接组件。
4. **图标是仓库资产。** `crates/talc-desktop/assets/icons/*.svg` 是从原 `src/ui/icons.tsx` 转出的描边图标（41 个），`src/icons.rs` 用 `include_bytes!` 编入，`AssetSource` 提供；渲染用 `svg().path("icons/IconX.svg")`，颜色继承 `currentColor`。不要手写重复图标。
5. **GPUI 层级与事件。** 没有 `z-index`：悬浮/覆盖元素用 `deferred` + `with_priority`；阻止冒泡在闭包内调用 `cx.stop_propagation()`；点击外部关闭用全屏透明层 + 弹出层空处理器。
6. **依赖锁定。** `gpui-kit` 与 `gpui-pre` 按精确版本锁定（`=0.12.0` / `=0.3.15`），不升浮动版本；升级先验证编译与中文输入。
7. **索引是缓存，不是真相。** 搜索/反链/出链/标签/图谱走 `talc-index`，不要遍历全库逐文件读。
8. **快照是安全网。** 覆盖保存前留快照（20 份 / 7 天 / 15 秒最小间隔），不要绕开 `talc-vault` 的写盘路径。
9. **平台边界。** 桌面壳只在 Windows 上编译（GPUI 的 DirectX 后端）；其余 crate 保持可移植，CI 在 Linux 上跑它们。

## 编码规范（工具强制）

- Rust：workspace 级 `unsafe_code = deny`（仅 `window_drag.rs` 的 Win32 拖动一处 `#[allow(unsafe_code)]`）；clippy `unwrap_used` / `expect_used` / `panic` 为 `deny`（测试可用 `#[allow(...)]` 局部豁免）。
- `cargo fmt --all -- --check` 与 `cargo clippy --workspace --exclude talc-desktop --all-targets -- -D warnings` 必须通过；桌面壳另行 `cargo clippy -p talc-desktop --all-targets -- -D warnings`。
- 测试写在 crate 内 `#[cfg(test)]`；纯逻辑下沉的规则必须有边界用例。
- 提交信息遵循 Conventional Commits，**scope 必填**取模块名（`desktop`、`app`、`index`、`vault`、`git` 等），header ≤ 72 字符。

## Git 与 CI

- 分支：trunk-based，`main` 可发布；GPUI 工作走 `gpui-rewrite` 与阶段分支（`gpui/p3-*`、`gpui/p3d-*`），合并用 squash。
- CI：
  - `rust`（Ubuntu）：fmt、clippy（排除桌面壳）、全部可移植 crate 测试。
  - `desktop`（Windows）：`talc-desktop` 的 clippy 与测试。
  - `licenses`：cargo-deny，只报告。
- 本机注意：工作树路径过深时 MSVC 可能报 D8050（编译 libgit2 的 C 源失败），用 `CARGO_TARGET_DIR` 指到短路径即可。

## 常见变更的 checklist

- 新面板：状态进 `Workspace`（GPUI `Entity`），规则进 `talc-app`，数据走对应 crate；截图存 `docs/assets/` 并更新 `docs/visual-diff.md`。
- 新图标：直接把 SVG 放进 `assets/icons/` 并登记到 `src/icons.rs`（生成脚本已随前端源码一起删除）。
- 新依赖：许可限 MIT / Apache-2.0 / BSD / ISC，PR 说明用途，更新 `Cargo.lock` 与 `NOTICE.md`。
- 改错误路径：`AppError.code` 保持稳定、点分，`detail` 只给开发者。

## 已知技术债

- `talc-git` 仍偏大（>1700 行）。
- 图谱只有节点视图（环形布局），力导向布局与边绘制未移植；附件只能从 `attachments/` 选择插入，上传/拖放未接；替换栏只有「全部替换」；外部修改检测在切标签时触发而非文件监听。
- Markdown 语法高亮、`Ctrl+P` 等快捷键之外的键位仍在补齐。

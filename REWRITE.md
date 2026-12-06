# 项目重写系统指令：Tauri → GPUI（Discord 式完全重写）

适配说明：本项目使用 DSH 的 dsh-claude-preset。系统指令统一放入项目根目录 `AGENTS.md`，不使用 `CLAUDE.md`。每个阶段开始时，先输出计划，等确认后再改代码。每完成一个子任务停下来验证，不要一口气推完。

## 项目目标

将现有 Tauri 项目的 UI 层与前端逻辑完整迁移至 GPUI，最终产物是不含 WebView、不含 Tauri 依赖的纯 Rust 桌面应用。迁移后的视觉样式必须与原 Tauri 版本逐像素对齐，包括颜色、间距、圆角、字体、阴影。迁移按四个阶段严格顺序推进，不提前跳入下一阶段。主分支 `main` 保持 Tauri 版本可用；创建 `gpui-rewrite` 分支承载全部 GPUI 工作。备份代码时只保留源码，排除 `target`、`dist`、`node_modules`、`.next` 等构建产物。每个阶段结束必须产出可验证的中间状态：能编译、能运行、能对比。GPUI 目前仍是 pre-1.0 框架，依赖必须锁定经过测试的 commit 或版本，不使用浮动依赖。

## GPUI 关键心智模型（每次修改 UI 时必须遵守）

- GPUI 没有 `z-index`，层级由渲染顺序决定。需要悬浮或覆盖的元素必须用 `gpui` 的 `deferred` 包裹，并用 `with_priority` 设置优先级，延迟到基础层之后绘制。
- 鼠标事件从子到父冒泡。阻止冒泡用 `cx.stop_propagation()`，且必须在闭包内部调用，不能链式调用。
- 点击外部关闭的标准模式是：全屏透明 overlay 监听 `on_mouse_down`，弹出层内容注册空的 `on_mouse_down` 阻断冒泡。右键菜单还要额外处理关闭菜单的那一次点击不应穿透到底层 UI。
- 状态放在 `Entity` 中；修改后调用 `cx.notify()` 触发重绘；订阅其他 Entity 用 `cx.observe` 或 `cx.subscribe`。
- UI 渲染是混合模式：以声明式描述界面，GPUI 转化为 GPU 指令；空闲时不持续重绘。

## 可用 crate 与组件策略

- 核心使用 `gpui`。
- 优先复用 `gpui-component`（`longbridge/gpui-kit`），它提供 Popover、Dropdown、ContextMenu、Dock、Split、Button、Input 等成熟组件。能用现成组件的禁止手写轮子。
- 没有现成组件的再手写，并注明是否用了 `deferred`、`stop_propagation` 等关键模式。
- 如需 overlay 超出窗口边界，可评估 `gpui-fast`。
- 所有依赖锁定版本或 commit。

## 可访问性注意事项

GPUI 中只有被赋予 `id` 的元素才会进入无障碍树，简单 `child` 文本对屏幕阅读器不可见。迁移时给交互元素和关键文本赋 `id`。若项目有硬性无障碍合规要求，在阶段 3 单独评估成本，不要默认浏览器 A11y 能力会自动迁移。

## 每个阶段的工作纪律

- 阶段开始时先输出计划，包括 Context、推荐方案、关键文件、验证闭环、风险点。等确认后再改代码。
- 每个子任务完成时停下验证。
- 每个阶段结束提交 PR，PR 标题带阶段编号和模块名。更新对应文档。
- 不要提前修改下一阶段内容。
- 遇到 GPUI API 破坏性变更时，先锁版本或换 commit，再继续。

# 视觉差异台账（P3a 起）

逐组件记录 GPUI 版本与原 WebView 版本的差异、原因与状态。每个子阶段结束时更新。

## 记录方法

- 截图：`cargo run -p talc-desktop`，或用 `tools/shot.ps1` 自动起停并裁窗口截图：

  ```powershell
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\shot.ps1 -Theme dark  -Out docs/assets/p3a-dark.png
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\shot.ps1 -Theme light -Out docs/assets/p3a-light.png
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\shot.ps1 -Theme sepia -Out docs/assets/p3a-sepia.png
  ```

  `TALC_THEME=dark|light|sepia` 只影响启动主题，交互式切换仍在标题栏右侧。

- 原版对照：`main` 分支的 Tauri 版本（`pnpm dev` 浏览器模式与桌面壳渲染一致）。
- 状态取值：**已对齐**（肉眼与色值均一致）、**近似**（有可解释的渲染差异）、**待做**（还没迁到 GPUI）。

## P3a：基座壳

P3a 只交付窗口、主题令牌与标题栏骨架，**没有对应的原版界面**——WebView 版本的同一位置是
Tauri 窗口装饰 + `ui/shell/TitleBar.tsx`。因此这一轮记录的是「基座自身的已知差异」。

| 项                 | 原 WebView 版本                                               | GPUI 现状                                            | 状态   |
| ------------------ | ------------------------------------------------------------- | ---------------------------------------------------- | ------ |
| 窗口边框与圆角     | 由系统窗口装饰决定，内容区直角                                | `titlebar: None`，自绘 40px 顶栏；窗口直角、无系统栏 | 近似   |
| 最小化/最大化/关闭 | `WindowControls.tsx` 自绘按钮，走 Tauri 窗口命令              | P3a 未画，Alt+F4 可关                                | 待做   |
| 顶栏高度           | `--h-bar: 40px`                                               | `metrics.h_bar = 40.0`                               | 已对齐 |
| 顶栏底色           | `--titlebar-bg` = `--bg-bar`                                  | `colors.titlebar_bg` = `bg_bar`                      | 已对齐 |
| 下边框             | 1px `--stroke`                                                | 1px `colors.stroke`                                  | 已对齐 |
| 画布底色           | `--bg-canvas`（深色 #1c1c1e / 浅色 #ffffff / 米色 #faf3e2）   | `colors.bg_canvas`，三套已截图核对                   | 已对齐 |
| 强调色             | `--accent`，深色提亮、浅色加深，5 种可选                      | `accent_palette()` 逐主题映射                        | 已对齐 |
| 字号档位           | `data-size` 三档：正文 14.5 / 16 / 17.5                       | `metrics.fs_body`，单测覆盖                          | 已对齐 |
| 栏宽档位           | `data-width` 三档：720 / 820 / 960                            | `metrics.measure`，单测覆盖                          | 已对齐 |
| 字体渲染           | WebView 的亚像素抗锯齿 + `text-rendering: optimizeLegibility` | GPUI 自带字形光栅化，未开清晰度调优                  | 近似   |
| 阴影               | 两层 `box-shadow`（`--shadow-1/2`）                           | 令牌已提取为两层 `Shadow`，P3a 无弹层可验证          | 待做   |
| 滚动条             | `::-webkit-scrollbar` 10px、圆角 8、半透明滑块                | 组件库滚动容器自带外观，未定制                       | 待做   |
| 动效               | `cubic-bezier(.32,.72,0,1)`，四档时长                         | `MotionTokens` 已提取，P3a 无交互动画                | 待做   |
| `color-mix` 软底   | 浏览器实时混色（强调色软底、选区、引用块）                    | `with_alpha()` / `mix()` 在 Rust 里算，等价          | 已对齐 |
| `backdrop-filter`  | 面板毛玻璃效果（`panels.css` 有使用）                         | GPUI 无等价 API，P3b 用不透明度近似并记录            | 待做   |

截图（窗口 1196×768，逻辑尺寸 1180×760 + 系统边框）：

- `docs/assets/p3a-dark.png`
- `docs/assets/p3a-light.png`
- `docs/assets/p3a-sepia.png`

## P3b 起的对照清单

迁移到每个屏时按这个顺序验收，结果记在本文件对应小节：

1. 顶栏与窗口控件：高度、底色、控件间距、拖拽区、按钮悬停态。
2. 标签条：标签宽度策略、关闭按钮位置、活动态、拖拽排序预览。
3. 侧栏：268px 默认宽、分组标题、行高、悬停/选中底色。
4. 文件树：缩进、展开箭头、图标、重命名输入框、右键菜单层级。
5. 分屏：分隔条命中区、拖拽时的落位高亮、比例夹取 0.15–0.85。
6. 命令面板：遮罩、面板圆角与阴影、候选项行高、匹配高亮、空态。
7. 编辑器与预览：正文字号/行高（1.9）、栏宽、光标、选区、源码着色。
8. 状态栏、设置、Git、快照、模板、引导：逐屏截图对比。

## 已知不可完全对齐项

- `backdrop-filter`（毛玻璃）：GPUI 没有等价效果，用带 alpha 的底色近似，差异记入对应屏。
- 浏览器默认字体回退顺序与 GPUI 的字体匹配规则不同，中文优先落到雅黑，西文可能有 1px 级差异。
- 系统窗口阴影由 OS 绘制，GPUI 自绘弹层阴影需要逐层模拟，深浅可能与 CSS 版本略有出入。

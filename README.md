# Talc

一个面向"博客放在 git 仓库里"的 Markdown 写作工具。桌面端，Rust + Tauri，
前端 SolidJS + CodeMirror 6。

当前状态：**可用原型**。三个互不共享状态的模式，各自拥有独立的工具条、侧栏、
状态栏与快捷键表：

- **博客**：文章库（草稿 / 已发布 / 页面 / 仓库文件四类）/ 大纲 / 变更（Git）/ 站点 /
  发布前检查，源码模式下右侧显示预览。
- **笔记**：文件树 / 快速切换 / 语法搜索 / 标签 / 书签 / 图谱，右侧反链 / 出链 / 大纲 /
  属性，以及索引驱动的双链补全与改名联动；可配置日记与模板、历史版本快照、首次启动引导。
- **简单**：只有一张纸，没有工具条，也没有侧栏。

切换模式不丢缓冲：每个模式一份编辑器状态，撤销栈与光标原样恢复。

尚未实现：笔记的 Canvas（JSON Canvas 画布，见 `docs/rfc/0007` P3）、站点主题预览
（见 `docs/adr/0005-preview-resolver.md`）。

## 为什么是它

- **一份文本，三种呈现。** 源码、混合、所见即所得共用同一份文档与同一个编辑器实例，
  切换只换装饰层，撤销栈不丢，也不改写源文件。所见即所得带格式栏，代码块按语言着色，
  源码模式有行号与中文友好的等宽字体。
- **沉浸写作。** `Ctrl+Shift+F` 隐藏除纸面以外的一切，只留正文。
- **三套主题。** 深色、浅色、米色（暖调纸张），另有五套主题色、三档字号、三档正文宽度，
  以及可开关的类纸张背景。
- **属性是表单，不是 YAML。** front-matter 用控件编辑，写回时只替换被修改的标量，
  注释、键序、引号风格原样保留。
- **预览是博客本身。** 目标是把站点主题的 CSS 注入预览容器，而不是另造一套排版。

## 开发

```bash
pnpm install
pnpm dev        # 浏览器内开发，http://localhost:5183
pnpm check      # typecheck + lint + format
pnpm build

pnpm tauri dev  # 桌面应用（含 Rust 侧）
cargo test --workspace
# 一万篇夹具的性能冒烟（不进 CI）
cargo test -p talc-index --release -- --ignored --nocapture
```

调试用的 URL 参数：`?route=blog|notes|simple`、`?theme=dark|light|sepia`、`?lang=zh-CN|en-US`、
`?vault=<路径>`（仅在桌面版生效，用于直接挂载一个真实仓库）。

## 目录

```
src/
├── app/        应用装配、全局状态、快捷键
│   └── modes/  模式注册表、会话、上下文（三个模式互不共享状态）
├── notes/      笔记模式：独立外壳、布局树、面板、索引查询、命令面板
├── ui/         外壳与面板
│   ├── shell/  标题栏、工具条、侧栏框、模式菜单
│   ├── blog/   博客模式：文章库、属性抬头、站点、状态栏
│   └── simple/ 简单模式
├── editor/     CodeMirror 6 集成、实时预览装饰、主题
├── preview/    markdown 渲染与预览容器
├── ipc/        与 Rust 的类型化边界（唯一出口）
├── doc/        front-matter 解析与补丁
├── i18n/       多语言字典与 t()
└── styles/     设计令牌与样式
src-tauri/
├── src/        Tauri 命令层（只做参数校验与转发）
└── crates/
    ├── talc-core    结构化错误、路径规范化
    ├── talc-md      front-matter 补丁、markdown 渲染
    ├── talc-vault   文件树、安全文本读写
    ├── talc-site    站点探测
    ├── talc-git     Git 状态、提交、推送
    ├── talc-index   笔记索引：解析、链接解析、查询、改名联动
    └── talc-watch   库级文件监听（300ms 防抖）
docs/adr/       架构决策记录
```

## 预览

博客模式右侧的预览按阶梯解析，越靠前越接近站点的真实效果：

预览只有**内置排版**一种，且只在**源码模式**下出现——另外两种模式里编辑器本身就是渲染结果。
站点主题预览（借真实页面、借样式表、运行站点）已暂时移除，设计记录见
`docs/adr/0005-preview-resolver.md`。

自定义站点写一份配置即可，不需要改代码：

```json
{
  "base": "dist",
  "page": "dist/index.html",
  "container": ".prose",
  "css": ["dist/assets"]
}
```

「站点」面板会显示这次用了哪一级、借了哪个页面、哪几个样式表，并说明降级原因；
「写入配置」把当前探测结果落成文件，用户在它上面改就行。细节见
`docs/adr/0005-preview-resolver.md`。

## 快捷键

博客与简单模式共用全局键位；笔记模式自成一套（路由处就分叉）。

| 组合                      | 博客 / 简单 | 笔记                        |
| ------------------------- | ----------- | --------------------------- |
| `Ctrl+S`                  | 保存        | 保存                        |
| `Ctrl+O`                  | 打开文件    | 快速切换                    |
| `Ctrl+P` / `Ctrl+K`       | 侧栏搜索    | 命令面板                    |
| `Ctrl+Shift+F`            | 沉浸写作    | 全局搜索                    |
| `Ctrl+N`                  | —           | 新建笔记                    |
| `Ctrl+E`                  | —           | 直观 / 混合 / 源码          |
| `Ctrl+W`                  | —           | 关闭标签                    |
| `Ctrl+Z` / `Ctrl+Shift+Z` | 撤销 / 重做 | 撤销 / 重做                 |
| `Ctrl+\` / `Ctrl+Shift+\` | —           | 左右 / 上下分屏             |
| `Ctrl+Alt+←/→`            | —           | 后退 / 前进（鼠标侧键同效） |
| `Ctrl+B`                  | 侧栏        | 左栏                        |
| `Ctrl+Shift+L`            | —           | 右栏（反链）                |
| `Ctrl+,`                  | 设置        | 设置                        |
| `Esc`                     | 关闭浮层    | 关闭浮层                    |

笔记正文里 `Ctrl+点击` `[[双链]]` 跳转；解析不到的链接会先确认再建同名笔记。

简单模式没有侧栏，也没有搜索面板，`Ctrl+K` 在它里面不响应。

## 笔记索引

笔记的搜索、反链、出链、标签、大纲、双链补全全部查同一份内存索引（`talc-index`），
不再每次全盘扫描。索引是**缓存**不是真相：

- 打开库时读 `.talc/index/index.v1`（JSON，带版本与库根指纹），对不上就全量重建；
- 库在 git 仓库里时，打开时顺手把 `.talc/` 补进仓库的本地忽略列表（`.git/info/exclude`，
  不动被跟踪的 `.gitignore`），已经忽略则不动；
- `talc-watch` 监听库内改动，安静 300ms 后批量增量更新；
- 每 30 秒按 mtime 对账一次，补上监听丢掉的改动（`git checkout`、网络盘）；
- 索引坏了、丢了都不影响正文：最坏情况是重开库时多花一秒重建。

实测（release，一万篇 × 约 30 行）：首次索引 0.96s，单文件增量 0.6ms，
全文查询 48ms。预算与降级顺序见 `docs/rfc/0007` §5.9。

## 启动

窗口默认隐藏，前端画完首屏才叫醒它，所以"启动"= **进程启动到首屏可见**。
这一段分两截，只有第二截是应用能控制的：

| 段                   | 生产构建 | 开发模式 | 说明                                      |
| -------------------- | -------- | -------- | ----------------------------------------- |
| 进程 → WebView2 就绪 | ~300ms   | ~300ms   | 运行时初始化，改不了                      |
| 页面 → 首屏可见      | ~140ms   | ~220ms   | 入口求值 40/100ms + 首次布局 ~70ms + 绘制 |

量法（不依赖桌面壳，只跑前端）：

```bash
pnpm dev                                    # 开发模式
node tools/boot-bench.mjs --url http://localhost:5183/
pnpm build && npx vite preview --port 5184  # 生产构建
node tools/boot-bench.mjs --url http://localhost:5184/ --enforce
```

基线在 `tools/boot-baseline.json`，超过 10% 视为回归（第一轮当热身，不计入中位数）。
CI 的 `web` job 会跑一遍并**硬判请求数与字节数**——这两个只受构建产物影响；
耗时在共享 runner 上会抖 2 倍，本地想看时间门禁加 `--enforce-timing`。

三条结构性约束：

- **露面要等首屏块。** 启动台、笔记外壳、工作区都是按需块，`firstScreen()` 等到货
  之后才叫醒窗口——否则用户先看见一张空画布，卡片随后弹进来。启动台保持独立块而
  不是并进入口：并进去会让每个模式的静态闭包都背上它十几个模块（笔记首屏的
  118KB 预算就是这么守住/撑破的）。
- **首屏之前只做画像素的事。** 快捷键、生命周期副作用、右键菜单与 tooltip 挂在
  `ShellRuntime` 里，由 `main.tsx` 在窗口露面后置位（`src/app/boot.ts`）。
- **预取不排队。** 首帧之后 3 路并发拉编辑器与各面板，失败无所谓。

## 约定

**提交信息**用 Conventional Commits，scope 必填且取模块名：

```
feat(editor): 表格 Widget 支持 Tab 导航
fix(preview): 修正滚动同步在折叠块处回环
perf(doc): 属性写回改为最小 splice
```

**分支**：trunk-based。`main` 永远可发布；工作分支 `feat/<scope>-<slug>`、
`fix/`、`refactor/`、`docs/`，存活不超过 5 天。合并用 squash。

**规模**：单文件 ≤ 300 行（TS，ESLint 强制）、≤ 400 行（Rust，CI 的 `pnpm check:lines`
强制）、单函数 ≤ 60 行、嵌套 ≤ 4 层。超过就拆，不要靠注释分区。Rust 侧的历史欠账
登记在 `tools/line-budget.json`，棘轮只允许变小。

**依赖**：许可证限 MIT / Apache-2.0 / BSD / ISC。新增依赖需在 PR 里说明用途。

**文案**：面向用户的字符串一律走 `t("key")`，中英字典在 `src/i18n/`，键名类型
由 `zh-CN` 推导，缺翻译会编译失败。

## 许可

MIT OR Apache-2.0

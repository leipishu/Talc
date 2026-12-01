# Talc

一个面向"博客放在 git 仓库里"的 Markdown 写作工具。桌面端，Rust + Tauri，
前端 SolidJS + CodeMirror 6。

当前状态：**可用原型**。三个互不共享状态的模式，各自拥有独立的工具条、侧栏、
状态栏与快捷键表：

- **博客**：文章库（草稿 / 已发布 / 页面 / 仓库文件四类）/ 大纲 / 变更（Git）/ 站点 /
  发布前检查，源码模式下右侧显示预览。
- **笔记**：文件树 / 搜索 / 日记，右侧反链 / 大纲 / 属性。
- **简单**：只有一张纸，没有工具条，也没有侧栏。

切换模式不丢缓冲：每个模式一份编辑器状态，撤销栈与光标原样恢复。

尚未实现：表格的可视化编辑、站点主题预览、diff 视图、
笔记模式的全文搜索与标签汇总（目前搜索只匹配文件名）。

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
cargo test -p talc-core -p talc-md -p talc-vault -p talc-site
```

调试用的 URL 参数：`?route=blog|notes|simple`、`?theme=dark|light|sepia`、`?lang=zh-CN|en-US`、
`?vault=<路径>`（仅在桌面版生效，用于直接挂载一个真实仓库）。

## 目录

```
src/
├── app/        应用装配、全局状态、快捷键
│   └── modes/  模式注册表、会话、上下文（三个模式互不共享状态）
├── ui/         外壳与面板
│   ├── shell/  标题栏、工具条、侧栏框、模式菜单
│   ├── blog/   博客模式：文章库、属性抬头、站点、状态栏
│   ├── notes/  笔记模式：右栏、日记、状态栏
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
    └── talc-git     Git 状态、提交、推送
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

| 组合                                 | 作用                                    |
| ------------------------------------ | --------------------------------------- |
| `Ctrl+S` / `Ctrl+O` / `Ctrl+Shift+O` | 保存 / 打开文件 / 打开文件夹            |
| `Ctrl+K` 或 `Ctrl+Shift+P`           | 命令面板                                |
| `Ctrl+B` / `Ctrl+Shift+B`            | 侧栏 / 右栏（编辑器内 `Ctrl+B` 是加粗） |
| `Ctrl+Shift+F`                       | 沉浸写作                                |
| `Ctrl+,`                             | 设置                                    |
| `Esc`                                | 关闭浮层，退出沉浸                      |

## 快捷键

| 组合                                 | 作用                                    |
| ------------------------------------ | --------------------------------------- |
| `Ctrl+S` / `Ctrl+O` / `Ctrl+Shift+O` | 保存 / 打开文件 / 打开文件夹            |
| `Ctrl+K` 或 `Ctrl+Shift+P`           | 命令面板                                |
| `Ctrl+B` / `Ctrl+Shift+B`            | 侧栏 / 右栏（编辑器内 `Ctrl+B` 是加粗） |
| `Ctrl+Shift+F`                       | 沉浸写作                                |
| `Ctrl+,`                             | 设置                                    |
| `Esc`                                | 关闭浮层，退出沉浸                      |

## 约定

**提交信息**用 Conventional Commits，scope 必填且取模块名：

```
feat(editor): 表格 Widget 支持 Tab 导航
fix(preview): 修正滚动同步在折叠块处回环
perf(doc): 属性写回改为最小 splice
```

**分支**：trunk-based。`main` 永远可发布；工作分支 `feat/<scope>-<slug>`、
`fix/`、`refactor/`、`docs/`，存活不超过 5 天。合并用 squash。

**规模**：单文件 ≤ 300 行（TS）/ 400 行（Rust），单函数 ≤ 60 行，嵌套 ≤ 4 层。
超过就拆，不要靠注释分区。由 ESLint 与 CI 强制。

**依赖**：许可证限 MIT / Apache-2.0 / BSD / ISC。新增依赖需在 PR 里说明用途。

**文案**：面向用户的字符串一律走 `t("key")`，中英字典在 `src/i18n/`，键名类型
由 `zh-CN` 推导，缺翻译会编译失败。

## 许可

MIT OR Apache-2.0

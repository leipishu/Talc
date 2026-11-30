# Talc

一个面向"博客放在 git 仓库里"的 Markdown 写作工具。桌面端，Rust + Tauri，
前端 SolidJS + CodeMirror 6。

当前状态：**可用原型**。可打开文件夹、编辑并保存文件、按站点探测结果浏览仓库、
在应用内提交与推送；三种视图、属性面板、预览（L1 内置排版 / L2 主题 CSS）、
双链与反向链接、可选 Vim 模式、深浅主题、命令面板均已接入。

尚未实现：表格的可视化编辑、开发服务器直连预览（L3）、diff 视图。

## 为什么是它

- **一份文本，三种呈现。** 源码、写作、比对共用同一个编辑器实例与同一份文档，
  切换视图不丢撤销栈，也不改写源文件。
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

调试用的 URL 参数：`?mode=source|live|split`、`?theme=light|dark`、`?vault=<路径>`
（仅在桌面版生效，用于直接挂载一个真实仓库）。

## 目录

```
src/
├── app/        应用装配、全局状态、快捷键
├── ui/         外壳组件（标题栏、侧栏、属性面板、命令面板）
├── editor/     CodeMirror 6 集成、实时预览装饰、主题
├── preview/    markdown 渲染与预览容器
├── ipc/        与 Rust 的类型化边界（唯一出口）
├── doc/        front-matter 解析与补丁、示例文档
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

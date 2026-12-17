# 临时修复方案 · Issue #181

> 本文件用于锁定本次任务范围，防止上下文或操作中遗漏；全部完成后逐条核对。
> 分支：`chore/issue-181-misc`（从 main 拉出）；所有提交在该分支；最终开 PR 链接 issue #181。

## 任务清单

- [x] 0. 建立临时方案文件（本文件）+ 拉出杂活分支
- [x] 1. 表格中的代码块样式与外部不一致：统一为外部代码块样式（见截图）
- [x] 2. 行内代码颜色与背景色改用强调色系列（accent 设计令牌）
- [x] 3. 修复表格导出 xlsx 时提示文件写不进去
- [x] 4. 修改导出逻辑：无论表格还是整篇文件导出，点击导出后弹出文件浏览窗口，由用户选择保存位置
- [x] 5. 导出 PDF/Word 中 ``` 代码块允许跨页切分，但每个页面上显示的必须是完整的圆角框背景
- [x] 6. 修复导出 HTML 时深色模式代码高亮：不能直接照搬浅色颜色，应像应用内一样做相应调整
- [x] 7. 修复应用内 diff 代码框缺少红绿高亮（导出中已有）
- [x] 8. GitHub 链接扩展
  - [x] 8a. `@[gh-user]xxx` 直观模式显示 `@xxx`，悬停出名片，点击跳转
  - [x] 8b. `#[gh-issue ; proj="https://xxx"]xxx` / `#[gh-pr ; proj="https://xxx"]xxx`：悬停 + 跳转，导出保留链接，直观模式显示 `#123`
  - [x] 8c. 直观模式工具栏添加可下拉菜单（GH），提供上述三种语法
  - [x] 8d. 作为扩展「github链接」；设置中开关，默认仅笔记模式开启
- [x] 9. 全部完成后逐条核对本文件（见下表）
- [x] 10. 提交所有改动到杂活分支，开 PR 链接 issue #181

## 核对记录

| #   | 结果 | 关键实现                                                                                                                                                                                                                                      |
| --- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 通过 | `src/styles/panels.css`：`.cm-table code` 合并进 `.cm-inline-code` 规则，统一等宽/强调色                                                                                                                                                      |
| 2   | 通过 | `panels.css` 行内代码用 `--accent` + `--accent-soft`；`html_css.rs` 注入 `--code-ink/--code-wash`；`docx/inline.rs` 行内 run 用强调色 + 淡底                                                                                                  |
| 3   | 通过 | `src-tauri/src/commands/export.rs` 规范化目标绝对路径；`talc-converter/lib.rs` 显式目标不再偷偷加序号；表格导出走系统保存对话框                                                                                                               |
| 4   | 通过 | 新增 `src/app/export/pickTarget.ts`；`run.ts` 与 `table.ts` 导出前统一弹保存窗，取消即收手                                                                                                                                                    |
| 5   | 通过 | `html_css.rs`：`pre` 允许跨页 + `box-decoration-break: clone`；DOCX 代码块行不加 `cantSplit`，每页碎片保留底色与边框                                                                                                                          |
| 6   | 通过 | `codeSpans.ts` 增深色色板并按主题分缓存；`assets.ts` 把 dark 传入；HTML 导出用深色 token 值                                                                                                                                                   |
| 7   | 通过 | `panels.css`：`.hljs-addition` / `.hljs-deletion` 用 `--diff-add` / `--diff-del` 及淡底                                                                                                                                                       |
| 8   | 通过 | 新增 `src/ext/github.ts` 扫描三种语法；编辑器原子 widget + 悬停卡片 + 点击跳转；`markdownRules.ts` 预览按开关展开；`talc-converter/parse/github.rs` 导出保留链接；`GithubMenu.tsx` 工具栏下拉；`features.ts` 新增 github 开关（默认仅笔记开） |

## 追加任务（第二轮反馈）

- [x] A. 修复持续出现的「保存失败：文件写不进去」：原子写改用唯一临时文件，避免固定 `*.talc-tmp` 被并发保存或外部程序锁定。
- [x] B. 各模式文档里的外链统一 Ctrl/Cmd+左键（中键保留）用默认浏览器打开；普通左键只阻止 WebView 导航。
- [x] C. GitHub 语法在直观 / 混合模式左键弹出编辑浮窗：用户改用户名；issue / PR 等价，填项目（`owner/repo` 或完整链接）和序号（带不带 `#` 都行），Ctrl/Cmd+左键仍可直接跳转。
- [x] D. DOCX / PDF 代码块跨页：DOCX 每行一个段落且保留不设 `cantSplit`；HTML/PDF 每行包成块级片段，每页碎片继续 clone 背景与圆角边框。
- [x] E. 追加任务全部跑通检查后提交到同一分支并更新 PR #182。

- [x] F. 导出预览里的长代码块按行分页：每个碎片复制 `pre` 的底色 / 边框，语言标签只留第一片，避免整块挪到下一页。
- [x] G. Windows 开发构建的「另存为」权限提示：`pnpm tauri dev` 的 Rust 目标目录改到 `%LOCALAPPDATA%/Talc/dev-target`，产物不再继承工作区的 Low 完整性标签；下载 / 文档等 Medium 目录可正常保存。

## 核对记录（追加）

| #   | 结果 | 关键实现                                                                                                                                                                                                                                                                             |
| --- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A   | 通过 | `talc-vault/io.rs` 的 `unique_temp()` 用进程号 + 序号 + 时间戳生成同目录唯一临时文件，写失败与改名失败都清理临时文件；新增两条单测                                                                                                                                                   |
| B   | 通过 | `app/links.ts` 全局链接守卫要求 Ctrl/Cmd（auxclick 例外）；`editor/linkEdit.ts` 新增 `externalLinkEditor()` 挂到三种视图；`preview/Preview.tsx` 与 `preview/embeds.ts` 同步口径                                                                                                      |
| C   | 通过 | `ext/github.ts` 新增输入归一化与源码拼装；`editor/githubEdit.ts` 双字段浮窗复用 `.linkpop`；`editor/kit/modes.ts` 按视图模式挂 `githubEditor(mode === "wysiwyg")`：直观模式左键弹浮窗，混合模式左键留给光标编辑，两种模式 Ctrl/Cmd+左键都跳转；悬停名片显式 `data-link-open="plain"` |
| D   | 通过 | `emit/docx/code.rs` 每行一个 `Paragraph`，仍不设 `cantSplit`；`emit/highlight.rs` 新增按行块级片段；`emit/html.rs` 代码块改用按行输出；`html_css.rs` 保留 `box-decoration-break: clone` 与自动分页                                                                                   |
| F   | 通过 | `app/export/preview.ts` 去掉内容区 `min-height` 后按真实内容高度分页；`splitPre()` 每页只保留一个 `<pre>` 碎片，先填满当前页剩余空间再换页，每片复制底色/边框，语言标签只留首片                                                                                                      |
| G   | 通过 | `tools/tauri.mjs` 在 Windows `dev` 时把 `CARGO_TARGET_DIR` 指向 `%LOCALAPPDATA%/Talc/dev-target`；新目录无 Low 标签，构建出的 `talc.exe` 为 Medium                                                                                                                                   |
| H   | 通过 | 所有模式行内代码统一：`.cm-inline-code` / `.cm-table code` / `.cm-src-inline-code` 用 `--font-source`（中英文字体与源码模式一致）、强调色文字 + `--accent-soft` 底色；再用 `.cm-editor ... *` 压住内层 token 的绿色与字体，列表/表格/无嵌套都一致                                    |
| I   | 通过 | diff / patch 代码块在后端无前端片段时也按行首 `+/-` 补红绿（HTML/PDF/Word 共用 `highlight::diff_lines`）；阅读预览继续走 `.hljs-addition/.hljs-deletion`                                                                                                                             |
| J   | 通过 | issue / PR 编号统一：`gh-issue` 与 `gh-pr` 等价，前后端都指向 `/issues/N`；悬停名片调 GitHub API 取标题/状态/作者/评论/标签/描述/时间，PR 再补分支、增删行数、合并与草稿状态，用 `pull_request` 字段分辨 PR 或 Issue；卡片加宽到 360px                                               |
| K   | 通过 | GH 浮窗点击边界改为校验真实字符矩形，点行尾空白不再弹窗；直观模式 diff / patch 代码块逐行套 `hljs-addition` / `hljs-deletion`，与预览、导出一致                                                                                                                                      |

## 验证

- `pnpm check`：typecheck / lint / prettier / IPC / 行数 / 错误码 / 样式棘轮全部通过。
- `pnpm test --run`：40 文件、352 测试全部通过。
- `cargo clippy --workspace --all-targets -- -D warnings`：通过。
- `cargo test -p talc-converter --lib -- --skip export_bindings`：64 通过（跳过的 11 个绑定导出测试在本沙箱因写文件权限被拒绝而失败，与本次改动无关）。
- `cargo test -p talc-vault --lib -- --skip export_bindings`：30 通过。
- `cargo run -p talc-converter --example fixtures`：生成 HTML/DOCX 样张；DOCX 代码块无 `cantSplit`，HTML 代码块含 58 个按行块级片段；Edge 无头打印得到 11 页 PDF。
- `node --check tools/tauri.mjs`：通过；在 `%LOCALAPPDATA%/Talc/dev-target` 完成 debug 构建，`icacls` 确认新 `talc.exe` 不再带 Low 完整性标签。
- GitHub 编辑浮层拆成 `githubEditLazy.ts` 动态 import，避免整套表单进入笔记首屏；`pnpm build && node tools/bundle-budget.mjs --enforce` 通过。基线从 146.3KB 调到 154.2KB，理由是 issue #181 新增的 GitHub 链接扩展本身属于合理增长，且已把浮层实现移出静态闭包。

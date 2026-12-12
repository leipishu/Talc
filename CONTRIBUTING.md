# 参与贡献

感谢你改进 Talc。README 面向使用者，只讲 Talc 能做什么；这里收集开发与维护所需的
全部细节。架构约定与 AI 代理约定见 [AGENTS.md](AGENTS.md)，许可证见
[LICENSE](LICENSE) 与 [NOTICE.md](NOTICE.md)。

安全漏洞**不要开公开 Issue**，请按 [SECURITY.md](SECURITY.md) 走私密报告；安全边界、
已知取舍与依赖门禁也写在那份文档里。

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
pnpm check          # typecheck + lint + format:check + IPC / 行数 / 错误码 / 样式检查
pnpm build          # 类型检查 + 前端构建，产物在 dist/
pnpm tauri          # Tauri CLI 透传
```

Rust 侧：

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test -p talc-core -p talc-md -p talc-vault -p talc-site
cargo check -p talc          # 先执行 pnpm build，命令会嵌入 dist/

# 一万篇夹具的性能冒烟（不进 CI）
cargo test -p talc-index --release -- --ignored --nocapture
```

调试 URL 参数（浏览器开发时有用）：`?route=blog|notes|simple`、`?theme=dark|light|sepia`、
`?lang=zh-CN|en-US`；桌面版还可用 `?vault=<路径>` 直接挂载真实仓库。

## 代码放在哪里

界面与每次按键都会走到的逻辑放在 `src/`；文件、进程、批量扫描放在 `src-tauri/crates/`；
`src/ipc/` 是两侧唯一的调用边界。不要在组件里直接调用 `invoke`。新命令要同时补上类型化封装、
Rust 命令和 handler 注册。三种模式（blog / notes / simple）各自持有会话状态，切走再切回
应原样恢复。新增全局状态前先确认它确实需要跨模式共享。用户可见文案通过 `t("key")` 获取；
先在 `zh-CN.json` 加键，再补齐 `en-US.json`。

```text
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
    ├── talc-index   笔记索引：解析、链接解析、查询、改名联动、图谱
    ├── talc-watch   库级文件监听（300ms 防抖）
    ├── talc-job     可取消的后台命令与进度事件
    ├── talc-dev     站点开发服务器与本地代理
    └── talc-assoc   .md 文件关联（仅 Windows 有实现）
docs/adr/       架构决策记录
```

完整目录职责与不可绕过的约束以 [AGENTS.md](AGENTS.md) 为准；代码与配置冲突时以代码为准。

## 提交前自检

1. `pnpm check` 通过。
2. `cargo fmt --all -- --check` 与 `cargo clippy --workspace --all-targets -- -D warnings` 通过。
3. 改到 crate 时运行对应的 `cargo test -p <crate>`；前端目前没有自动化测试，请手动验证
   受影响的模式与视图。
4. 新增依赖时确认许可证属于 MIT / Apache-2.0 / BSD / ISC，并在 PR 中说明用途；同步更新
   [NOTICE.md](NOTICE.md)。
5. 不要提交 `node_modules/`、`dist/`、`target/` 或本地日志。
6. TS 单文件 ≤ 300 行，Rust 单文件 ≤ 400 行；单函数 ≤ 60 行、嵌套 ≤ 4 层。Rust 的
   历史欠账登记在 `tools/line-budget.json`，棘轮只允许变小。

lefthook 会在 `pre-commit` 检查暂存文件的格式并跑 typecheck，在 `commit-msg` 跑 commitlint。

## 性能

预算来自 RFC-0007 §5.9，由 `.github/workflows/bench.yml` 每晚跑一次；PR 不跑基准，
但下面这些约束在评审时必查。

| 指标                 | 预算            | 测量方式                   |
| -------------------- | --------------- | -------------------------- |
| 首次索引 1 万篇      | ≤ 3s            | `pnpm bench`               |
| 单文件增量索引       | ≤ 30ms          | `pnpm bench`               |
| 全文搜索 1 万篇      | ≤ 80ms          | `pnpm bench`               |
| 索引内存（1 万篇）   | ≤ 80MB（Linux） | `pnpm bench` 的 `memoryMb` |
| 进入笔记（外壳挂载） | ≤ 100ms         | `pnpm bench:ui`            |
| 冷开笔记             | ≤ 120ms         | `pnpm bench:ui`            |
| 切换标签（缓存命中） | ≤ 30ms          | `pnpm bench:ui`            |
| 按键到状态更新       | ≤ 8ms（中位数） | `pnpm bench:ui`，p95 另报  |
| 启动到可输入         | ≤ 800ms         | `pnpm bench:ui`            |

本地跑基准：

```bash
pnpm bench                       # 生成/复用夹具，打印实测值，写 .perf/latest.json
pnpm bench:enforce               # 超预算时退出码 1（与夜间 job 一致）
pnpm bench --baseline .perf/baseline.json --enforce
pnpm bench --update-baseline     # 把本机结果写成基线，后续对比超过 20% 会失败
```

前端体积：`pnpm build && pnpm bench:bundle`。它量两个数：`NotesApp-*.js` 本身（60KB 预算）
与它的静态 import 闭包（棘轮，基线在 `tools/bundle-baseline.json`，增长超过 5% 失败）。
闭包目前是 300KB 量级，主要是编辑器与预览，拆分它们是把闭包降到 60KB 的下一步。
有意增大时先在本地跑 `pnpm bench:bundle --update-baseline` 并提交基线。

夹具默认 1 万篇、固定随机种子，放在 `.perf/fixture`（已 gitignore），第二次运行直接复用。
夜间 job 允许超出预算 20% 再失败，同时把上一次报告作为参考基线打印差值（不参与失败判定）；
内存只在 Linux 上有读法，其他平台显示为 `—` 并跳过。

前端冒烟基准（无头 Chrome，起生产构建的预览）：

```bash
pnpm build
pnpm preview --port 5183 --strictPort
pnpm bench:ui --enforce
```

它读页面里的 `talcPerf`：启动、进入笔记、冷开、切标签、按键到状态更新五项，逐项对表。
本地用 `--enforce` 对绝对预算；夜间 job 只收集趋势并打印与上次的差值，不作为失败条件
（CI runner 的绝对耗时不是目标机器，启动项能差到数倍）。

前端埋点只在开发构建、`?profile=1` 或 `localStorage.talc.perf=1` 时生效：

```ts
import { mark, measure, spanAsync } from "../perf/marks";

mark("notes:route");
measure("notes:mount", "notes:route");
await spanAsync("notes:index-open", () => api.openIndex(root));
```

控制台执行 `talcPerf.report()` 按耗时倒序列出最近记录与长任务统计。

写代码时守住这几条：

1. 禁止每键 IPC；跨进程一次交互一次往返。
2. 重量级组件必须按需加载 + 空闲预取，不塞进启动包（见 ADR-0012）。
3. 列表超过 200 行必须虚拟滚动。
4. 面板开合用 `transform/width` + `contain: layout paint`，不触发整树重排。
5. 切换标签只 `setState`，不重建 `EditorView`。
6. 每帧回调合并到 `requestAnimationFrame`，`ResizeObserver` 不得直接改布局。

## 站点预览配置

预览解析的设计见 [ADR-0005](docs/adr/0005-preview-resolver.md)：优先借真实页面的容器与
样式表，再逐级降级。当前实现只有内置排版，且只在源码模式出现；站点主题预览
（借真实页面、借样式表、运行站点）已暂时移除。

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
「写入配置」把当前探测结果落成文件，用户在它上面改就行。

## 笔记索引实现

笔记的搜索、反链、出链、标签、大纲、双链补全都走 `talc-index` 的同一份内存索引，
不要另写全库遍历。索引是**缓存**，不是真相；任何不一致以磁盘为准。

- 打开库时读 `.talc/index/index.v1`（JSON，带版本与库根指纹），对不上就全量重建。
- 库在 git 仓库里时，打开时把 `.talc/` 补进仓库的本地忽略列表
  （`.git/info/exclude`，不改被跟踪的 `.gitignore`），已忽略则不动。
- `talc-watch` 监听库内改动，安静 300ms 后批量增量更新。
- 每 30 秒按 mtime 对账一次，补上监听丢掉的改动（`git checkout`、网络盘）。
- 索引坏了、丢了都不影响正文：最坏情况是重开库时多花一秒重建。

实测（release，一万篇 × 约 30 行）：首次索引 0.96s，单文件增量 0.6ms，全文查询 48ms。
预算与降级顺序见 `docs/rfc/0007` §5.9。

## 启动路径

窗口默认隐藏，前端画完首屏才叫醒它。因此"启动"指**进程启动到首屏可见**，分两段，
只有第二段是应用能控制的：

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
CI 的 `web` job 会跑一遍并**硬判请求数与字节数**；耗时在共享 runner 上会抖 2 倍，
本地想看时间门禁加 `--enforce-timing`。

三条结构性约束：

- **露面要等首屏块。** 启动台、笔记外壳、工作区都是按需块，`firstScreen()` 等到货
  之后才叫醒窗口——否则用户先看见一张空画布，卡片随后弹进来。启动台保持独立块，
  不是并进入口：并进去会让每个模式的静态闭包都背上它的模块依赖。
- **首屏之前只做画像素的事。** 快捷键、生命周期副作用、右键菜单与 tooltip 挂在
  `ShellRuntime` 里，由 `main.tsx` 在窗口露面后置位（`src/app/boot.ts`）。
- **预取不排队。** 首帧之后 3 路并发拉编辑器与各面板，失败无所谓。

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

## 重构

本项目曾尝试用 GPUI 重构，但因 UI 复杂性与精力有限，结果并不理想。在本条目移除之前，
不要提交应用框架重构相关的 PR（会被立即关闭）。

## 许可

Talc 采用 MIT / Apache-2.0 双许可，你可以任选其一。除非你明确声明其他条款，提交即表示
同意你的贡献按同样的双许可发布。第三方组件与分发义务见 [NOTICE.md](NOTICE.md)。

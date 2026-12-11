# RFC-0012 · 站点控制台：配置、主题与开发预览

- 状态：草案（待评审）
- 日期：2026-12-10
- 影响面：`app/modes`（标签模型）、`ui/shell`（窗格分派）、`ui/blog`（控制台）、
  新增 `talc-dev` crate、`tauri.conf.json`（CSP）、IPC 契约、i18n
- 关联：RFC-0011（站点画像，本 RFC 接替其 §4.1 / §4.3 的界面部分）、ADR-0004（站点主题预览）、
  ADR-0008（Rust 边界）
- 前置阅读：`AGENTS.md`、ADR-0012（按需加载）

---

## 0. 结论摘要

1. **配置不再是侧栏面板，而是一种标签页。** 侧栏只能放「概览 + 检查摘要 + 打开控制台」，
   真正的编辑发生在 `站点控制台` 这个**虚拟标签页**里——它和文章标签一样参与分屏、
   拖拽、焦点切换，只是正文由表单渲染，不是 CodeMirror。
2. **虚拟标签是新增的一等公民，不是特例分支。** `TabState` 增加 `virtual` 字段，
   打开、查重、聚焦、关闭全部复用现有标签机制；`EditorSurface` 只多一个分派点。
3. **控制台内四个分页**：配置 / 数据 / 主题 / 预览。前两个是 RFC-0011 已有的能力搬家，
   后两个是新增。
4. **主题管理按框架分两档。** Hugo / Hexo 的主题是仓库里的目录，可以装、换、删、更新；
   Docusaurus / Astro 的主题是 npm 依赖，只能装与换，不提供删除。VitePress / VuePress
   的主题是代码（`.vitepress/theme`），不进市场，只给「打开主题目录」。
5. **主题市场用随应用发布的索引，不做 GitHub 搜索。** 索引是打包进二进制的 JSON，
   字段固定、可审计、零网络；「检查更新」是可选动作，走一次 HTTP 拉新索引。
   搜索 GitHub 会撞配额与鉴权，也会把不确定的结果塞进一个需要「装完就能用」的动作里。
6. **开发服务器是一等能力，预览是它的一个视图。** 进程、端口、日志在 Rust；
   显示位置四选一：控制台内嵌 / 独立标签页（推荐）/ 独立窗口 / 系统浏览器。
7. **默认「独立标签页」**：它能被拖到任意窗格、能和文章并排，是唯一同时满足
   「应用内」「可布局」「不抢配置的地方」的选项。被 `X-Frame-Options` 拒绝时自动降级到独立窗口。

预计工作量 **19–27 人日**（单人、熟悉本仓库；不含视觉稿）。

---

## 1. 现状与三个断点

| 现状                           | 代码位置                               | 断点                                   |
| ------------------------------ | -------------------------------------- | -------------------------------------- |
| 配置编辑挤在侧栏「站点」面板里 | `ui/blog/SitePanel.tsx` + `ConfigList` | 侧栏宽度 240–320px，一屏放不下 20 个键 |
| 主题只能看 `theme:` 一个值     | `ConfigList`（字典里的 `theme` 行）    | 装了哪些、能不能换、怎么装，都没有入口 |
| 没有预览回路                   | ADR-0004 只做「构建产物 + 槽位替换」   | 想看成品的真实样子，得切出应用开终端   |

`Stage` 的每个窗格现在固定渲染 `PropsBar + Toolbar + Editor`（`ui/shell/Stage.tsx`），
标签只认磁盘文件。要放控制台，最小改动是在 `EditorSurface` 里加一个分派点，
而不是再造一套「面板全屏」的机制——那会绕开分屏、拖拽和焦点管理。

---

## 2. 虚拟标签页

### 2.1 模型

```ts
export type VirtualKind = "console" | "preview";

export interface TabState {
  id: string;
  path: string | null; // 虚拟标签为 null
  // …原有字段不变…
  /** 虚拟标签：没有磁盘正文，正文由专用组件渲染。
   *  同一个 (kind, key) 只允许一个实例，`openVirtual` 负责查重。 */
  virtual?: { kind: VirtualKind; key: string };
}
```

- **`key` 的含义**：`console` 用仓库根（一个仓库一个控制台）；`preview` 用仓库根 + 端口，
  这样换站点时旧预览不会串台。
- **不参与脏标记**：`text` / `saved` / `dirty` 恒为空，`Ctrl+S` 在虚拟标签上是「提交当前表单」，
  没有可提交的就什么都不做（不弹「已保存」的假提示）。
- **视图切换隐藏**：`source / hybrid / wysiwyg` 对虚拟标签没有意义，`PaneView` 与顶栏那组
  在焦点落在虚拟标签时整组禁用（不是隐藏——隐藏会让顶栏跳一下）。

### 2.2 打开与关闭

```ts
// app/document.ts
export function openVirtual(kind: VirtualKind, key: string): void {
  const existing = sessions[route()].tabs.find(
    (tab) => tab.virtual?.kind === kind && tab.virtual.key === key,
  );
  if (existing) return focusTab(existing.id);
  addTab({ path: null, virtual: { kind, key } });
}
```

- 关闭控制台不丢状态：表单草稿在内存 store 里，重开还在；配置值本来就来自磁盘。
- 关闭预览标签**不停止服务器**：服务器是仓库级状态，不是标签级。重新打开标签即重连。
- 会话持久化只存 `{ kind, key }`；重启后控制台自动恢复，预览不恢复（进程已经没了）。

### 2.3 渲染分派

`EditorSurface` 多一个分支，其余不动：

```tsx
const virtual = () => tabVirtual(ctx.id, pane());

return (
  <Show when={virtual()} fallback={<>{/* PropsBar / Toolbar / Editor */}</>}>
    {(tab) => (tab().kind === "console" ? <SiteConsole /> : <DevPreview />)}
  </Show>
);
```

`TabStrip` 上虚拟标签用图标区分（控制台用 `IconSliders`，预览用 `IconGlobe`），
标题走 i18n（`console.title` / `preview.title`），不显示文件名。

---

## 3. 站点控制台

顶部一个 `Segmented`（已有组件）：**配置 / 数据 / 主题 / 预览**。

| 分页 | 内容                                       | 复用                       |
| ---- | ------------------------------------------ | -------------------------- |
| 配置 | 字典 + 取值 + 引导 + 就地编辑              | `ConfigList`（从侧栏搬来） |
| 数据 | `tags.yml` / `authors.yml` / `data/*.yaml` | `DataList`（从侧栏搬来）   |
| 主题 | 已装主题、当前主题、市场入口               | 新增 `ThemePanel`          |
| 预览 | 开发服务器状态、日志、打开方式             | 新增 `DevPanel`            |

侧栏 `SitePanel` 收缩为三块：概览（框架 / 内容根 / 标记）、检查摘要（前 3 条 + 「查看全部」）、
一个「打开控制台」按钮。检查明细也进控制台，避免侧栏出现第五个页签。

> 这一节接替 RFC-0011 §4.1 的五页签与 §4.3 的三栏编辑器。0011 的字典、行级补丁、
> 写前备份、数据表读写全部沿用，只是换了容器。

### 3.1 配置文件原文：第二个视角

表单（「配置」页）认识的是「写在一行里的键值」：YAML / TOML / JSON 与 TS/JS 配置
（`title: "x"`、`baseURL = "x"`）都能就地改，写回只替换那一行的值，引号风格与行尾注释保留。
它做不了的是**结构**：块（`params:` 下面一坨）、块列表（`tags:` 下面一串 `- x`）、
对象数组（`nav: [{ … }]`）——拆开再拼回去必然写坏，这些只显示「共 N 项设置」与子键。
数据表、翻译表、侧栏定义与主题入口属于代码，也不走表单。

于是控制台加了**「配置文件」页**（顶部页签切换）：左边是画像里的全部配置文件，
右边是代码编辑器（CodeMirror 6，按扩展名懒加载 yaml / toml / json / js / ts 的语言包，
行号、缩进、Tab、搜索、`Ctrl+S` 保存）。表单改不了的那几类都在这里改。

三条边界：

1. **清单即白名单。** `site_config_files` 返回画像登记的路径；`site_read_config` /
   `site_write_config` 只认这份清单，前端拿不到"写仓库里任意文件"的能力。
2. **写前备份共用一套。** 整份写入走 `patch::write_patched`，落在同一个
   `.talc/backup/<时间戳>/` 下；内容没变则不写、不留空备份。
3. **可写 ≠ 可表单改。** `ConfigFile.writable` 表示"能写"（代码编辑器），
   `ConfigEntry.writable` 表示"能用行级补丁改"：除了 `ReadOnly` 与数据/翻译/侧栏/
   schema，还要求这个值写在同一行里（`Found::inline`）——块形式不给输入框，
   否则用户敲完回车只会看到「文件里找不到这个键」。

**自定义站点的 JSON。** 没有框架字典的站点（`custom`）靠 JSON 认配置：根目录的
`*.json`、`public/config.json`、`src/config/*.json` 登记为 `Site` 角色；`data/` 与
`src/data/` 下的 JSON 登记为 `Data`，只进代码编辑器。`public/` 里只收名字像配置的
文件（`config` / `site` / `theme`…），贡献图、搜索索引这类运行期数据不进清单。
顶层键与嵌套叶子（`profile.name`、`copy.nav.home`）各出一张卡片，**按原键名显示、
不猜语义、不显示解释**——自定义站点没有可依据的官方字典。JSON 的键与值用
`serde_json` 解析，缩进与单行写法都不影响读取；但单行 JSON 不给输入框（行级补丁
找不到值的边界），改它去「配置文件」页。工具链清单（`package.json`、`tsconfig.json`…）
不进清单，避免把构建文件当站点配置改坏。

框架站点的解释按框架各自维护（`config.<id>.*`），以官方文档为准：同一个键名在不同
框架里语义不同（Hugo `baseURL` 带结尾斜杠、Hexo `url` 不带；VitePress `base` 是部署
路径、Astro `base` 是子路径），不再共用一套术语。

同时把「块」从值里拿掉：`ConfigEntry` 多一个 `shape`（`scalar` / `list` / `map` / `absent`）
与 `children`（块的直接子键）。卡片显示「共 N 项设置」加子键列表，不再把 `{}` 当值。
换行写的列表（`tags:` 下面一串 `- x`）也一并读成列表——以前它们被当成"未设置"。

---

## 4. 主题管理

### 4.1 按框架分两档

| 框架       | 主题形态                         | 发现                        | 装 / 换 / 删 / 更新        |
| ---------- | -------------------------------- | --------------------------- | -------------------------- |
| Hugo       | `themes/<name>/` 目录            | 扫 `themes/*` + 读 `theme:` | 全支持（git）              |
| Hexo       | `themes/<name>/` 或 npm 包       | 扫 `themes/*` + 读 `theme:` | 全支持（git 或 npm）       |
| Docusaurus | npm 依赖（`@docusaurus/*`）      | `package.json` 依赖         | 只装 / 换，不删            |
| Astro      | npm 依赖（`@astrojs/*`、主题包） | `package.json` 依赖         | 只装 / 换，不删            |
| VitePress  | 代码（`.vitepress/theme/`）      | 目录存在性                  | 无市场，只「打开主题目录」 |
| VuePress   | 代码（`.vuepress/theme/`）       | 目录存在性                  | 同上                       |

「不删」是有意的：删一个 npm 依赖会让构建直接失败，而删一个 `themes/` 目录最多是主题回退。
能安全撤销的操作才给按钮。

### 4.2 换主题

换主题 = 改一行配置，复用已有的行级补丁：

```rust
patch_config(root, "hugo.toml", "theme", "paper")
```

风险档是 `Safe`（改错只是主题找不到，构建会明确报错），不需要二次确认；
但换完要立刻提示「需要重启开发服务器」，并把重启做成一个按钮。

### 4.3 装主题

- **git 来源**（Hugo 全部、Hexo 一部分）：`git clone --depth 1 <repo> themes/<slug>`。
- **npm 来源**（Hexo 一部分、Docusaurus、Astro）：`npm install <pkg> --ignore-scripts`。
  先不执行安装脚本——主题的 postinstall 是任意代码执行。
- 两个动作都是长进程：走 §6 的同一套进程管理（日志、超时、可中止），不新开一套。
- 失败要能回滚：只删本次新建的目录 / 只 `npm uninstall` 本次装的包，不碰用户原有文件。

---

## 5. 主题市场

### 5.1 索引从哪来

**随应用发布一份 JSON**，`include_str!` 进二进制：

```json
{
  "version": 1,
  "updated": "2026-12-10",
  "themes": [
    {
      "id": "hugo-papermod",
      "name": "PaperMod",
      "framework": "hugo",
      "repo": "https://github.com/adityatelange/hugo-PaperMod",
      "demo": "https://adityatelange.github.io/hugo-PaperMod/",
      "license": "MIT",
      "summary": "简洁、快速、支持暗色与搜索",
      "install": { "kind": "git", "path": "themes/PaperMod" }
    }
  ]
}
```

- **不做 GitHub 搜索**：未鉴权 60 次/小时，鉴权要用户配 token；结果还可能是「一个只有
  三个文件的半成品主题」。市场要的是「点了能装、装完能看」，不是搜索结果页。
- 索引规模先控制在 40–60 条（Hugo 与 Hexo 各占一半），按 stars 与最近提交排序，
  由发布流程维护。加条目是改一个 JSON 文件，不需要改代码。
- 「检查更新」是可选动作：拉一次远程 JSON 覆盖缓存，失败就继续用内置的。
  不做后台自动更新。

### 5.2 安装前的三件事

1. **依赖探测**：`git` / `npm` 在不在 PATH。缺了就只给「复制命令」，不假装能装。
2. **许可证**：条目必须带 `license`。GPL 主题装进 MIT 项目要在确认框里说清楚。
3. **风险确认**：Hugo 模板可以用 `os.ReadFile` 读本机任意文件；Hexo 主题是 JS，
   构建即执行。确认框文案要直说这一点，而不是「确定要安装吗」。

---

## 6. 开发服务器

### 6.1 命令从哪来

| 框架       | 默认命令                       | 端口来源       |
| ---------- | ------------------------------ | -------------- |
| Hugo       | `hugo server -D --port {port}` | 默认 1313      |
| Hexo       | `hexo server -p {port}`        | 默认 4000      |
| VitePress  | `package.json` → `docs:dev`    | 从 stdout 解析 |
| VuePress   | `package.json` → `docs:dev`    | 从 stdout 解析 |
| Docusaurus | `package.json` → `start`       | 默认 3000      |
| Astro      | `package.json` → `dev`         | 默认 4321      |

- 先读 `package.json` 的 `scripts`，按偏好表挑第一个存在的；都没有才用默认命令。
- 每个仓库可以在设置里覆盖 `devCommand` 与 `devPort`（存 `blogConfig`，与 `articleDir` 同级）。
- 端口被占：先探测，占了就 +1 再试，最多 10 次；实际端口以 stdout 里的 URL 为准。

### 6.2 Rust 侧：新增 `talc-dev`

```rust
pub struct DevServer {
    pub root: String,
    pub command: String,
    pub status: DevStatus,   // Stopped | Starting | Running | Failed
    pub url: Option<String>,
    pub pid: Option<u32>,
}
```

- **必须持续抽干管道**。子进程写满 stdout 缓冲区会阻塞，表现是「服务器启动了但页面打不开」。
  两个线程分别读 stdout / stderr，写进 500 行环形缓冲。
- **就绪判定**：优先解析 stdout 里的 URL（Hugo、Vite 都会打印）；30 秒内没等到就轮询
  TCP connect，60 秒超时转 `Failed`。
- **进程树清理**：Windows 用 `taskkill /PID <pid> /T /F`；macOS / Linux 递归 `pkill -P`。
  workspace 禁用了 `unsafe`，不能用 `pre_exec(setpgid)` 建进程组，这是已知限制——
  兜底是「停止失败时提示用户手动结束，并给出 PID」。
- **状态推送**：Tauri 事件（`dev://status`、`dev://log`），不做轮询。

### 6.3 文件监听必须排除构建产物

`talc-watch` 现在只跳过 `.talc` / `.git` / `node_modules` / `dist`。开发服务器会持续写
`public/`、`.vitepress/dist/`、`.docusaurus/`、`_site/`、`resources/`、`.hugo_build.lock`，
不排除的话每存一次盘文章列表就抖一次。**这一条不做，预览功能就没法用。**

---

## 7. 显示位置

| 方案           | 实现                                    | 优点                              | 代价                                 |
| -------------- | --------------------------------------- | --------------------------------- | ------------------------------------ |
| 控制台内嵌     | 预览分页里一个 iframe                   | 不用切页                          | 配置与预览抢地方，改配置时看不见预览 |
| **独立标签页** | 虚拟标签 `preview`，正文是 iframe       | 可拖到任意窗格、可与文章并排      | 需要 CSP 放行 `frame-src`            |
| 独立窗口       | `WebviewWindow` 指向 `http://localhost` | 不受 CSP / `X-Frame-Options` 限制 | 多一个窗口要管，位置不随主窗口       |
| 系统浏览器     | `openExternal`                          | 最稳，热更新一定正常              | 切出应用                             |

默认 **独立标签页**，设置里四选一，默认值可被单次操作覆盖（预览页顶部一个下拉）。

### 7.1 CSP 与「能不能被框」

- 现在 `tauri.conf.json` 的 CSP 没有 `frame-src`，回落到 `default-src 'self'`，
  **iframe 到 localhost 会被静默拦掉**。需要加：

  ```json
  "frame-src http://localhost:* http://127.0.0.1:*"
  ```

  `connect-src` 不用动：iframe 内部自成文档，HMR 的 WebSocket 归它自己管。

- 有些站点会发 `X-Frame-Options: DENY` 或 `frame-ancestors 'none'`。启动后由 Rust 发一次
  HEAD，读这两个头；命中就把默认显示位置改成「独立窗口」，并在预览页说明原因。
- 空白页 / 连不上时给明确状态：`Starting`（转圈 + 日志尾部）、`Failed`（错误 + 重试）。

---

## 8. 安全与回滚

| 动作           | 保护                                                   |
| -------------- | ------------------------------------------------------ |
| 改配置         | 行级补丁 + `.talc/backup/<毫秒>/`（RFC-0011 已有）     |
| 换主题         | 同上，只改一行                                         |
| 装主题（git）  | 只克隆到 `themes/<slug>`，失败删本次新建目录           |
| 装主题（npm）  | `--ignore-scripts`，失败 `npm uninstall` 本次装的包    |
| 删主题         | 移进 `.talc/trash`，可恢复（复用 `vault::trash_path`） |
| 启动开发服务器 | 不改仓库文件；只写 `.talc/dev.log`（可选）             |

不提供的：批量改配置、一键升级所有主题、自动修复构建错误。这三件事出错时都不可逆或难定位。

---

## 9. 与现有约束的关系

| 约束（AGENTS.md） | 本方案的落点                                                     |
| ----------------- | ---------------------------------------------------------------- |
| IPC 单一出口      | `dev_*` / `theme_*` 全部在 `src/ipc/` 封装，组件不直接 `invoke`  |
| 命令层保持薄      | 进程、端口、日志在 `talc-dev`；命令只做参数校验与转发            |
| 行数棘轮          | `talc-dev` 拆 `process.rs` / `probe.rs` / `log.rs`，单文件 ≤ 400 |
| 按需加载          | 控制台与预览走 `Async` + `chunks.ts`，不进启动包                 |
| 模式隔离          | 控制台标签只属于 blog 会话；`preview` 的 key 带仓库根，不跨模式  |
| 文案走 i18n       | 新增键进 `zh-CN.json` / `en-US.json`，主题名与命令原文不翻译     |
| 不启用 fs 插件    | 装主题走自有命令，不加 `fs:` 权限                                |

---

## 10. 分期

| 阶段 | 内容                                         | 产出                         | 人日 |
| ---- | -------------------------------------------- | ---------------------------- | ---- |
| M0   | 虚拟标签模型 + 控制台骨架（配置 / 数据搬家） | `openVirtual`、`SiteConsole` | 3–4  |
| M1   | 主题管理（发现 / 换 / 装 / 删 / 更新）       | `ThemePanel`、`theme_*` 命令 | 3–4  |
| M2   | 主题市场（索引、安装、许可证与风险确认）     | `themes.json`、`ThemeMarket` | 3–5  |
| M3   | 开发服务器（进程、端口、日志、状态事件）     | `talc-dev`、`dev_*` 命令     | 5–7  |
| M4   | 预览标签页 + 窗口 / 浏览器回退 + CSP         | `DevPreview`、`frame-src`    | 3–4  |
| M5   | 打磨：监听排除、失败态、i18n、空态           | 可用性收尾                   | 2–3  |

M0 单独可合：它只搬界面，不引入进程与网络。

---

## 11. 风险与取舍

1. **进程树清理是跨平台硬骨头。** `unsafe` 被禁用，拿不到 `setpgid`；Windows 的
   `taskkill /T` 与 Unix 的 `pkill -P` 覆盖绝大多数情况，但「npm 再 fork 一层」这种仍可能漏。
   兜底是明确告知 + 给出 PID，不假装停干净了。
2. **市场是维护负担。** 索引要人更新，条目会过期（仓库改名、许可证变化）。
   缓解：条目少而精，每条带 `updated` 字段，界面上显示「索引更新于 2026-12」。
3. **主题即代码。** Hexo 主题的构建脚本、Hugo 模板的 `os.ReadFile` 都能碰本机文件。
   只做确认与 `--ignore-scripts`，不做沙箱——沙箱要另起容器，超出桌面应用的范围。
4. **iframe 不一定能被框。** `X-Frame-Options` 存在时必须回退到独立窗口，
   所以「显示位置」不能写死成一个值。
5. **虚拟标签会碰「保存认焦点栏」的假设。** `Ctrl+S` 在控制台上要变成「提交当前表单」，
   在没有表单时必须是空操作。这条要在 `saveCurrent` 里显式分支，不能靠 `path === null` 兜底。
6. **开发服务器与文件监听打架。** 排除构建产物是 M3 的前置条件，不是可选项。

---

## 12. 验收

- 打开控制台 → 切到配置 → 改一个值 → 保存 → `git diff` 只有一行变化。
- 换主题 → 配置里 `theme:` 变了 → 预览页提示「需要重启」→ 点重启 → 页面换了。
- 装一个 Hugo 主题 → `themes/<slug>` 出现 → `theme:` 被改 → 预览能看到。
- 开发服务器：启动 → 就绪 → 关闭标签 → 重开标签仍连着 → 停止 → 进程消失（任务管理器确认）。
- 被 `X-Frame-Options` 拒绝的站点：自动落到独立窗口，预览页写明原因。
- `pnpm check`、`cargo clippy -D warnings`、`pnpm check:lines` 全绿。

# 秒开 / 首帧不卡 · 临时方案

> 分支：`perf/instant-open-warm`（从 main 拉出，先不开 PR）。
> 目标：三条路径的耗时工作全部搬到 Rust，主线程只做一次性 DOM 插入。

## 瓶颈定位（代码级）

### 1. 打开文件

`readInto → loadDocument → readDocument(IPC) → normalizeEol(TS 全量扫描) → rememberSnapshot → fileStamp(第二次 IPC) → openDoc`

- 两次 IPC 往返（read + stamp），其中 stamp 是 fire-and-forget 但仍占调度。
- `normalizeEol` 是主线程对整篇文本做 `includes + replace`，大文件 O(n) 拷贝。

### 2. 扩展块首露卡顿

`ExtBlockWidget.toDOM()` 在滚动进入视口时才同步执行：

- canvas：`parseScene + sceneSvg`（同步解析、拼 SVG），复杂场景数毫秒。
- math / mermaid：动态 `import()` + 渲染，首次加载模块，几十到几百毫秒。
- emoji：`scanShortcodes` 正则，便宜但每视口重复。

### 3. 本地图片

`assetUrls` 算候选 → `<img>` 逐个 error 重试 → 全失败再 `asset_probe`(IPC)。

- 错误的首候选要等 WebView 的加载失败事件才换下一个，肉眼可见延迟。
- 网络图按用户要求不动。

## 方案：Rust 侧 `prepare_document`（一次往返）

新增 crate `talc-open`：`prepare(path, root, prefixes, base)` 一次调用返回：

- `text`（Rust 内归一化 EOL）+ `eol` + `stamp` —— 合并 read/stamp，去掉 TS 全量扫描。
- `images`：`src → 已验证存在的本地绝对路径`（Rust `fs::metadata` 批量探测），
  网络地址原样回传。TS 直接拿这条 URL，不再 error 重试链。
- `canvas`：`code → SVG`（把 `scene.ts` + `sceneSvg.ts` 的静态部分移植到 Rust），
  首露直接插缓存，无解析。
- `emoji`：`code → 展开字符`，首露无正则。
- `blocks`：math / mermaid 的 code 清单，TS 据此在空闲时预加载模块（JS 渲染器无法下沉 Rust）。
- emoji 未纳入：本来就是同步正则查表、无模块加载，不是首露卡顿来源，移植只会引入双份词表漂移风险。

缓存：`path + stamp` 为键缓存解码后的文本，重复打开（切标签/重载）零读盘零解码；
写盘后 `forget_document` 让该路径失效。前端的图片/canvas 缓存按内容累积，支持分屏两篇文档。

## 边界（诚实交代）

- KaTeX / Mermaid 是 JS 库，渲染无法下沉 Rust；Rust 负责「识别 + 预取决策 + 缓存」，
  JS 只保留渲染本身，且模块在打开后的空闲时段预加载，滚动时不再是首次加载。
- CodeMirror 编辑器状态按 ADR-0008 留在 TS（每键/每帧路径），本次不动。
- 网络图按用户要求不碰，仍走浏览器原路径。
- 会话恢复的 stale 标签补读走 `app/hydrate.ts` 的空闲 loader（非交互点击路径），保持原样。
- 「任意大文件任意复杂都绝对零卡顿」做不到：首次打开必须读盘 + 解码，CodeMirror 建状态也
  在 JS 堆里。本次消除的是可避免的那部分——重复往返、主线程全量扫描、首露现解析、图片试错链。

## 验证结果

- `pnpm check`（typecheck / lint / format / IPC / 行数 / 错误码 / 样式 / i18n）：通过。
- `pnpm test`：42 文件、369 测试通过；`pnpm build` + `bundle-budget --enforce`：158.1KB / 上限 162KB。
- `cargo fmt --all -- --check`、`cargo clippy --workspace --all-targets -- -D warnings`、`cargo check -p talc`：通过。
- `cargo test -p talc-open --lib`：19 个逻辑测试通过（SVG 与 TS `sceneSvg` 固定样例逐字节对拍）。
  沙箱内 `export_bindings` 与写临时文件的测试因权限被拒（仓库既有现象），绑定改用 ts-rs 的
  `export_to_string` 导出后逐字节比对一致。
- 2.65MB / 400 个 canvas 块的文档：首次打开 9.57ms，指纹命中缓存 0.72ms（release 本机）。
- 不开 PR。

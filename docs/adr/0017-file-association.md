# ADR-0017 · `.md` 文件关联：安装器给开关，应用内给状态

- 状态：接受
- 日期：2026-12-09
- 相关：`src-tauri/crates/talc-assoc/`、`src-tauri/windows/installer-hooks.nsh`、
  `src-tauri/src/open_files.rs`、`src/app/externalOpen.ts`、
  `src/ui/settings/sections/Integration.tsx`、`src-tauri/icons/file/`

## 现象

双击一个 `.md`，Windows 会问"用什么打开"，或者干脆用记事本打开。装上 Talc 之后
这件事应该已经解决了——但装完没有任何入口能确认"到底关联上没有"，也没有地方
能把关联改回来。

## 背景

Windows 的默认程序分两层，边界很清楚：

1. `HKCU\Software\Classes` —— ProgID、扩展名映射、"打开方式"列表。程序可写。
2. `Explorer\FileExts\.md\UserChoice` —— 真正决定双击行为的键，带哈希。
   只有用户在"默认应用"里点过才会变；程序硬写会被判为篡改并回退。

所以"一键设为默认"能做的上限是：把第 1 层写全，并在**没有** UserChoice 时把
扩展名指过来。已经有 UserChoice 时只能把用户送到系统设置。

## 决策

1. **Windows 不用 `bundle.fileAssociations`。** 那条路在 `Section Install` 里
   无条件写注册表：装完就改不了，而且 DefaultIcon 只能指向 exe 自带图标。
   改成安装器页面上的复选框 + 自己的注册表写入，卸载时按同一批键清理。
2. **开关放在安装完成、点"完成"之前。** Tauri 的 NSIS 模板只暴露
   `NSIS_HOOK_PREFINISHPAGE` 这一个页面钩子，页面只能插在这里。复选框默认勾上；
   `/P` 被动安装跳过本页，不替用户做决定，但升级安装会沿用上一次的选择
   （`POSTINSTALL` 里发现 ProgID 还在就刷新路径）。
3. **应用内只读状态，不猜状态。** `talc-assoc` 读注册表返回 `registered` /
   `isDefault`；设置页按 `isDefault` 画勾。写完立刻重读一次，不缓存"应该已经是默认了"。
   写成功但 UserChoice 指向别人时，直接打开"默认应用"页，而不是反复提示。
4. **图标是"折角纸页 + M↓ + 右下角应用宝石"。** 纸页承担"这是文档"，M↓ 承担
   "哪种文档"，右下角贴一枚无背景的宝石（与应用图标同款七面）用来认出这是 Talc——
   像 VS Code 那样直接把应用标记叠在纸面角上，不镶圆角方块底衬、不加描边。折角用直角填满
   被切掉的角：画成圆弧会啃掉折角自身、露出纸色，看起来像"圆角被切了一块"。
   右上角沿对角线折进去：外轮廓在切口两端各做 r=40 的圆角，折角三角朝内折叠，
   它朝纸面内的那个尖端同样是 r=40 的圆角（`M600 60V170A40 40 0 0 0 640 210H750Z`），
   所以整枚图标没有尖点。折角三角用 `clipPath` 裁到纸页内，只露出折进来的一面。
   别把折角画成"角内的一层浅色"——那看着就是个完整的圆角矩形，没有折的语义。
   只有浅色一套（`src-tauri/icons/file/md-file-light.svg` → `node tools/file-icons.mjs`
   生成七档 `.ico`），DefaultIcon 固定指它，设置页不再提供风格切换。
5. **外部打开走单实例 + 队列。** 冷启动把命令行里的 `.md` 排队，前端画完第一帧
   `take_open_files` 取走；运行中由单实例插件转交参数并推 `talc://open-files`。
   打开策略按"这篇属于谁"分三档：笔记库内 → 笔记模式；某模式的根内 → 切过去；
   都不在 → 用简单模式打开这一篇（根取它所在的目录，历史按文件记）。绝不把
   库外文件塞进正在编辑的仓库。
6. **macOS / Linux 仍用 `fileAssociations`**，写在平台覆盖文件里
   （`tauri.macos.conf.json` / `tauri.linux.conf.json`）。macOS 的双击走
   `RunEvent::Opened`，与 Windows 的命令行是两条入口、同一个队列。

## 后果

- 用户能在两处看到同一件事：安装时可以选，装完之后在设置里能看到勾、能补关联。
- 代价：注册表布局有两份实现（Rust 与 NSIS），ProgID 与键路径必须同步；
  改一处要改两处，`talc-assoc` 的单测守着 ProgID 字面量。
- 已知边界：Windows 11 上若已被别的程序占用 UserChoice，程序无法静默夺回默认，
  只能引导用户在系统设置里确认——这是系统限制，不是实现缺陷。

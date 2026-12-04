# RFC-0009：编辑层统一（EditorKit）

> 状态：**已实现**（一个 PR 落地；原计划拆四个，评审后合并成一个）
> 关联：#3（索引与链接）之前必须先做，因为链接跳转与补全都长在这一层上
> 影响面：`src/editor/`、`src/notes/editor/`、`src/ui/editor/`

---

## 1. 现状：两套生命周期，笔记的模式切换是假的

`createEditorState`（`src/editor/state.ts`，58 行）已经是共享的"建状态"工厂，
但**编辑器的生命周期**被两边各写了一遍：

|          | 博客（含简单模式）                                                                                                            | 笔记                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 生命周期 | `src/editor/Editor.tsx`（291 行）：`mountInto` / `syncExtensions` / `watchTabs` / `watchReload` / `fillStale` / `releaseView` | `src/notes/editor/NotesEditor.tsx`（122 行）：`onMount` + 一个 `on(tabId)` |
| 视图缓存 | `views`（按 mode+tab 键）                                                                                                     | `views`（按叶子 id）                                                       |
| 状态缓存 | `saveState` / `dropState`（按 docKey）                                                                                        | `keepState` / `stateOf`（按 tabId）                                        |
| 模式切换 | `syncExtensions` 里 `applyMode(view, session.view)`                                                                           | **没有**                                                                   |
| 视图模式 | 三档：source / hybrid / wysiwyg                                                                                               | 两档：`"live"` / `"source"`                                                |

### 1.1 笔记切模式为什么没反应

`setTabMode`（`src/notes/store/tabs.ts:168`）只写 store：

```ts
setWorkspace("tabs", tabId, "mode", mode);
schedulePersist();
```

没有任何代码对已挂载的 `EditorView` 调 `applyMode`。而 `NotesEditor` 的 effect 只盯
`props.tabId`，模式变了不会触发重建；就算重建，`stateOf(tabId)` 也会把**旧模式的缓存状态**
原样还回来。结果就是：点"源码"按钮，正文一点变化都没有。

### 1.2 笔记只有两档模式，且没有 hybrid

`NotesTab.mode` 的类型是 `"live" | "source"`，`build()` 里把 `"live"` 映射成 `"wysiwyg"`。
`ViewMode`（`src/app/modes/types.ts`）是三值，混合模式在笔记里根本不存在。

### 1.3 能力分布是互补的，不是重叠的

| 能力                                      | 博客 | 笔记                 |
| ----------------------------------------- | ---- | -------------------- |
| `[[` 双链补全（`wikiComplete.ts`）        | ✅   | ❌                   |
| 行首 `/` 插入菜单（`slash.ts`）           | ❌   | ✅                   |
| 选区浮动工具条（`selectionBar.ts`）       | ❌   | ✅                   |
| 粘贴/拖入图片（`attachments.ts`）         | ❌   | ✅                   |
| 格式栏（`Toolbar.tsx`，13 个按钮）        | ✅   | ❌                   |
| front-matter 属性条（`PropsBar`）         | ✅   | 不适用               |
| 增量字数（`createMirror` + `countWords`） | ✅   | ❌（每次按键全量扫） |

更麻烦的是：`slashMenu` 用的是 `autocompletion({ override: [source] })`，**override 会整体替换
补全源**。所以笔记即使把 `wikiCompletions` 加进 `extra`，也会被斜杠菜单顶掉——两个必须合成一个。

### 1.4 onChange 的语义两边不同

博客：增量字数 → dirty 计算 → autosave 防抖 → 分屏路由。
笔记：写 text → 排保存。状态栏字数走 `countWords(全文)`，每次按键 O(n)。

---

## 2. 目标

1. **一个基类**管住 `EditorView` 的全部生命周期：挂载、换文档、换模式、外部重载、卸载。
2. **三种视图模式在三个模式里都成立**，且切换是即时的（不重建文档、不丢撤销栈）。
3. **能力模块化**：补全、斜杠菜单、选区工具条、附件粘贴都是可插拔的模块，谁需要谁挂。
4. **命令只有一张表**：格式栏按钮、斜杠菜单模板、快捷键都从同一张命令表渲染。
5. 博客与笔记各自只写"自己的那点差异"：博客是 front-matter / 体检 / git，笔记是索引 / 标签页 / 日记。

---

## 3. 设计

### 3.1 分层

```
src/editor/kit/
  session.ts     EditorSession —— 唯一持有 EditorView 的地方（从 Editor.tsx 抽出来）
  tabSync.ts     useEditorSync —— 切标签 / 切模式的接线，两种模式共用
  loader.ts      createLoader —— 补读正文：读盘、去重、空闲调度、失败回退
  modes.ts       ViewMode 三值、themeFor / decorationsFor / guttersFor / applyMode
  commands.ts    命令表（fmt.*），格式栏与斜杠菜单共用
  modules/
    completion.ts   双链补全 + 斜杠菜单合成一个 autocompletion
    selectionBar.ts 选中即弹（从 notes 提升）
    attachments.ts  粘贴/拖入图片（从 notes 提升）
```

`src/editor/` 下现有的装饰、widget、语言包不动——它们已经是纯扩展，本来就是共享的。

### 3.2 EditorSession

一个类，不依赖 Solid 上下文（两边 store 差异用回调传进去）：

```ts
interface SessionOptions {
  host: HTMLElement;
  comps: Comps;
  modules?: Extension; // 该模式额外挂的模块
  onChange: (update: ViewUpdate) => void;
  onCursor?: (line: number, column: number) => void;
}

class EditorSession {
  mount(): EditorView;
  /** 切文档：命中缓存就 setState，否则按当前 mode 新建 */
  open(key: string, text: string, mode: ViewMode, cursor?: { anchor; head }): void;
  /** 切模式：重配插槽 + 把新状态写回缓存 */
  setMode(mode: ViewMode): void;
  setEditable(on: boolean): void;
  /** 外部重载 / 改引用后同步：整篇替换，保留撤销栈 */
  replace(text: string): void;
  destroy(): void; // 存状态、摘 DOM、视图留在缓存里复用
}
```

关键点：`setMode` 必须**同时**做两件事——`applyMode(view, mode, comps)` 和
`keepState(key, view.state)`。只做前者，切走再回来会拿到旧模式的缓存状态，
"切了模式又变回去"就是这么来的。

### 3.3 模式统一

- `NotesTab.mode` 的类型从 `"live" | "source"` 改成 `ViewMode`；恢复会话时把
  `"live"` 迁移成 `"wysiwyg"`。
- 视图切换控件抽成共享组件 `<ViewSwitch value onChange />`：博客在标题栏，笔记在顶栏，
  两边都是三段（源码 / 混合 / 直观）。
- 新建标签默认进入 `settings().defaultView`（现在只有博客读这个设置）。

### 3.4 能力模块化

- **completion.ts**：一个 `autocompletion({ override: [wikiSource, slashSource] })`。
  两个源各自判断触发条件（`[[` 之后 / 行首 `/`），互不干扰。博客因此得到斜杠菜单，
  笔记因此得到 `[[` 补全。
- **selectionBar.ts**：从 `src/notes/editor/` 提升，两边都挂。博客已有格式栏，
  但"选中即弹"仍然更顺手；给一个设置项可以关掉。
- **attachments.ts**：从 `src/notes/editor/` 提升。博客里插图现在只能手写路径，
  这条对它收益最大。
- **commands.ts**：`format.ts` 的 `runFormat(view, action)` 已经覆盖 13 个动作。
  斜杠菜单的 11 条模板改成从命令表生成，不再维护第二份。

### 3.5 onChange 与字数

基类内置可选的增量字数（复用 `createMirror`），通过 `onText(text, edit)` 回调交给调用方：

- 博客：`countWords(text, edit)` → dirty → autosave。
- 笔记：`updateTabText` → scheduleSave；状态栏字数也走 `onText`，不再每次按键全量扫。

---

## 4. 落地顺序

按依赖关系一次做完，每一步都能独立编译：

1. **基类**：`kit/modes.ts`（从 `comps.ts` 搬）、`kit/base.ts`（从 `state.ts` 搬）、
   `kit/session.ts`（把 `Editor.tsx` 里那 6 个函数收进 `EditorSession`）。
2. **命令表**：`kit/commands.ts` 一张 15 条的表，格式栏与斜杠菜单都从它渲染。
3. **模块**：`kit/modules/` 下的补全（双链 + 斜杠合成一个 `autocompletion`）、
   选区工具条、附件粘贴。
4. **博客薄壳**：`Editor.tsx` 从 291 行降到 40 行，博客特有的东西挪到 `editor/hooks.ts`。
5. **笔记薄壳**：`NotesEditor.tsx` 从 122 行降到 30 行，笔记特有的东西挪到
   `notes/editor/hooks.ts`；`NotesTab.mode` 改成 `ViewMode` 并迁移旧值 `"live"`。
6. **视图切换**：笔记顶栏从两档变三档（与博客共用 `mode.*` 文案）；`Ctrl+E` 三档循环。

### 哪些是共用的，哪些是各模式自己的

| 层                      | 归属     | 内容                                                             |
| ----------------------- | -------- | ---------------------------------------------------------------- |
| `kit/base.ts`           | 共用     | 扩展装配顺序（history / markdown / 装饰 / 主题 / 行号插槽）      |
| `kit/session.ts`        | 共用     | 视图生命周期：挂载、换文档、换模式、补读、重载、卸载             |
| `kit/tabSync.ts`        | 共用     | 切标签 / 切模式的接线（先落盘、再换状态、最后补读）              |
| `kit/loader.ts`         | 共用     | 补读链路：读盘、并发去重、空闲调度、失败回退                     |
| `kit/modes.ts`          | 共用     | 三档视图模式的装饰与主题、`applyMode`                            |
| `kit/commands.ts`       | 共用     | 15 条格式命令（格式栏与斜杠菜单的唯一来源）                      |
| `kit/modules/*`         | 共用     | 双链补全 + 斜杠菜单、选区工具条、附件粘贴                        |
| `editor/hooks.ts`       | **博客** | 字数与自动保存、`assets/` 落盘、front-matter 资源根、loader 适配 |
| `notes/editor/hooks.ts` | **笔记** | 按叶子复用视图、按标签存状态、`scheduleSave`、库内附件、光标落盘 |
| `ui/editor/Toolbar.tsx` | **博客** | 直观模式下的格式栏（读共用命令表）                               |
| `ui/props/PropsBar.tsx` | **博客** | front-matter 属性条                                              |
| `notes/shell/*`         | **笔记** | 标签条、活动条、状态栏、回收站                                   |

## 5. 风险与取舍

1. **缓存状态与模式不同步**（最容易漏）。`stateOf` 按 tab 存，状态里带着旧 mode 的扩展配置。
   规则定死：凡是改 mode 的地方，必须紧跟一次 `keepState`。
2. **`COMPS` 是全局 Compartment**。多个视图共享同一组 key 是现有设计（状态级配置各存各的），
   `applyMode` 只影响被 dispatch 的那个 view。抽基类时不要把它改成每视图一份，
   否则状态在两栏之间搬运时会失效。
3. **`EditorSession` 不能依赖 Solid 上下文**。博客的 `Editor` 现在靠 `useMode()`；
   抽出来之后上下文读取留在薄壳里，类只收回调。
4. **斜杠菜单与双链补全的触发冲突**。合成一个 override 之后，两个源都要返回 `null` 让位；
   需要一个"谁先匹配"的顺序约定（`[[` 优先于 `/`）。
5. **笔记的 `mode: "live"` 是已落盘的数据**，必须做迁移，不能只改类型。
6. **不做的事**：不引入 ProseMirror 式的富文本模型，仍然是"markdown 源码 + 装饰"，
   只统一装配与生命周期。

---

## 6. 验收标准

- 三种模式里，源码 / 混合 / 直观都能即时切换，撤销栈与光标不丢。
- 笔记里 `[[` 能补全、行首 `/` 能出菜单、选中能弹工具条、粘贴图片能落盘。
- 博客里同样能用斜杠菜单与选区工具条。
- 切标签、切模式、外部重载、分屏之间来回切 20 次，编辑器不重建（用 DOM 节点身份验证）。
- 笔记状态栏字数与博客一致（同一篇同样的字数）。
- `pnpm check` / `pnpm build` / `cargo test` 全绿；`NotesApp` chunk 不超过 60KB gzip。

---

## 7. 实施补记：切标签不换文档

第一版落地后，笔记模式出现三个互相纠缠的症状：切标签不换正文、几个文件显示同一份
内容、切到博客再切回来正文空白。根因是**文档键被当成快照**：

- `useNotesSession` 收到的是 `props.tabId` 的字符串值，而 `Leaf` 的 `<Show>` 在标签
  之间切换时不会重建子组件。effect 永远只看到挂载时那一个值，`EditorSession.open()`
  从未被调用；`useNotesChange` 也把输入写回了旧标签。
- 补读回来的正文只填"空文档"（`adoptText` 的守卫），而缓存里那份"补读之前建的空
  状态"会被 `mount` 当成准据，于是正文补回来了、编辑器仍然是白的。

定下的规则：

1. **文档键一律用访问器传**，`EditorSession` 的 key / text / mode 都在调用时求值。
2. **`on(..., { defer: true })` 的首次回调拿不到上一个键**，不能写成
   `if (!prev) return`——那会把挂载后的第一次切换吞掉。
3. **缓存状态是空文档、而标签有正文时，缓存作废**，按正文重建（新建的空笔记除外）。
4. 补读是异步的，回填前要确认"还是不是当初那一篇"（`EditorSession.documentKey`），
   恢复光标要夹到 `doc.length` 以内，正文没补读回来之前不写盘。
5. 切标签、切模式、补读这三件事各自只有一份实现：`kit/tabSync` 与 `kit/loader`。

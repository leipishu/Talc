# ADR-0012 · 常驻外壳不挂 Suspense，异步块统一走 Async

- 状态：接受
- 日期：2026-12-05
- 相关：`src/app/async.tsx`、`src/app/chunks.ts`、`src/app/App.tsx`、`src/app/modes/registry.ts`

## 现象

切标签、换侧栏面板、点双链跳转、拖分隔条时，整个窗口会闪一下：不是局部重绘，而是
一整帧只剩窗口底色，下一帧又恢复。笔记模式最明显，博客模式在面板取数时也会出现。

## 根因

Solid 的 `<Suspense>` 用计数器管理可见性（`solid-js` 的 `Suspense` 实现）：
子树里任何一个 `createResource` 读到尚未完成的请求时调用 `increment()`，计数器
从 0 变 1 就把整块 `children` 换成 fallback；请求结束 `decrement()` 归零后重新
创建整棵子树。**触发条件不是"首次加载"，而是每次重新取数**。

`App.tsx` 原本把笔记模式整个挂在顶层 Suspense 里：

```tsx
<Suspense fallback={<div class="napp napp--boot" data-app="notes" />}>
  <NotesApp />
</Suspense>
```

笔记的面板都通过 `useIndexData` / `useTree` 取数，键里带着当前笔记路径与索引
revision。切一个标签，反链、出链、大纲三处资源同时换键重取 → 计数器加一 →
整个 `.napp` 被拆掉换成空占位 → 取完再重建。

复现方式：给窗口加 `--remote-debugging-port`，用 CDP 的 `Page.startScreencast`
录帧，同时在 `#root` 上挂 `MutationObserver`。切标签时能稳定看到

```
remove napp → add napp napp--boot → remove napp--boot → add napp
```

四个动作跨 0.3–0.5ms，落在相邻两帧之间；录屏里对应一帧纯色（rgb 28,28,30，
只有窗口底色），即用户看到的"频闪"。

## 决策

1. **外壳不挂 Suspense。** `src/app/async.tsx` 提供 `Async(key, load, fallback)`：
   模块没到货时渲染 `fallback`，到货之后同步取用并永久驻留。模块缓存按稳定键
   去重，注册表与 `preload.ts` 共用同一份。
2. **`lazy()` 全部换成 `Async`。** 涉及 `App`（笔记外壳）、`modes/registry`
   （工作区与侧栏面板）、`EditorSurface`（编辑器）、`Sidebar`（面板槽）。
   面板槽与编辑面原有的局部 Suspense 一并去掉。
3. **数据资源保持原样。** 没有 Suspense 上下文时 `createResource` 只保留旧值，
   不会清空任何界面；`useIndexData` 等门面本来就有 fallback 值。
4. 首次进入某个模式时仍可能看到一帧 `WorkspaceFallback`（模块确实还没到），
   这是真实的加载等待，与重取无关。

## 后果

- 资源重取只更新读它的那一小块；外壳、标签条、编辑器不再被拆。
- 实测（1920 宽桌面壳，笔记夹具库）：切标签 / 换面板 / 换视图 / 预览开合与拖动 /
  双链跳转 / 分屏与拖动共 20 余次交互，`MutationObserver` 记录的外壳销毁次数为 0，
  录屏 476 帧中不存在纯色帧，相邻帧平均差 0.11（修复前每次切标签都会出现一帧纯色）。
- 代价：异步块的占位由组件自己给（`Async` 的第三个参数），不再享受 Suspense 的
  统一 fallback。新增界面块时按 `chunks.ts` 的键登记，否则预取与按需加载会各下载一次。

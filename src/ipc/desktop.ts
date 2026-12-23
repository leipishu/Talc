/** True only inside the desktop shell. The browser build keeps working with
 *  in-memory sample data so `pnpm dev` stays usable for UI work.
 *
 *  用 `let` 导出（ESM 活绑定）：浏览器演示桥在 `main.tsx` 引导阶段安装
 *  `window.__TAURI_INTERNALS__` 后通过 `markDesktopBridge()` 把它置为 true，
 *  早于任何业务 store 与懒加载 chunk 的模块求值。 */
export let isDesktop =
  typeof window !== "undefined" &&
  "__TAURI_INTERNALS__" in (window as unknown as Record<string, unknown>);

export function markDesktopBridge(): void {
  isDesktop = true;
}

export class DesktopOnlyError extends Error {
  readonly code = "desktop.only";
}

/** 每个 IPC 调用的第一句：浏览器里没有后端，早点报错好过静默失败。 */
export function requireDesktop(): void {
  if (!isDesktop) throw new DesktopOnlyError("此操作仅在桌面版可用");
}

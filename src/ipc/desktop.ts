/** True only inside the desktop shell. The browser build keeps working with
 *  in-memory sample data so `pnpm dev` stays usable for UI work. */
export const isDesktop =
  typeof window !== "undefined" &&
  "__TAURI_INTERNALS__" in (window as unknown as Record<string, unknown>);

export class DesktopOnlyError extends Error {
  readonly code = "desktop.only";
}

/** 每个 IPC 调用的第一句：浏览器里没有后端，早点报错好过静默失败。 */
export function requireDesktop(): void {
  if (!isDesktop) throw new DesktopOnlyError("此操作仅在桌面版可用");
}

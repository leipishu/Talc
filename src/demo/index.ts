import { installMockTauriInternals, notifyParentReady } from "./bridge";
import { seedDemoEnvironment } from "./seedEnv";
import { seedCuratedSessions } from "./seedSessions";

export { openDemoWorkspace } from "./openDemo";

function normalizeDemoParam(raw: string | null): "blog" | "notes" | "simple" | null {
  if (raw === "blog" || raw === "notes" || raw === "simple") return raw;
  if (raw === "1") return "notes";
  return null;
}

/** 带 `?demo=` 落地时强制让初始主题与 URL `theme`（或默认深色）一致。
 *  同一 origin 下官网首页 iframe、`/demo` 页 iframe 共用 localStorage，若不覆写，
 *  上一次演示手动切过的浅色主题会盖掉 URL `?theme=dark`，造成外层深色、内层浅色错位。 */
function seedInitialTheme(themeParam: string | null): void {
  const theme = themeParam === "light" || themeParam === "sepia" ? themeParam : "dark";
  const key = "talc.settings.v2";
  let stored: Record<string, unknown>;
  try {
    stored = JSON.parse(window.localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
  } catch {
    stored = {};
  }
  const appearance =
    stored.appearance && typeof stored.appearance === "object"
      ? (stored.appearance as Record<string, unknown>)
      : {};
  window.localStorage.setItem(
    key,
    JSON.stringify({ ...stored, appearance: { ...appearance, theme } }),
  );
}

/** 浏览器环境启动桥：在 App 与 store 模块加载前调用。
 *  - 安装内存版 Tauri IPC 与事件总线，让 Git、站点、导出等面板走真实 UI；
 *  - 准备虚拟文件库、快照、书签、配置；
 *  - 带 `?demo=blog|notes|simple` 时用精心排好的初始会话直接落地。 */
export function installBrowserDemo(): void {
  // 给启动路径留一个标记：官网内嵌演示走公网，首屏阶段不做后台预取（见 app/preload.ts）。
  (window as unknown as { __TALC_BROWSER_DEMO__?: boolean }).__TALC_BROWSER_DEMO__ = true;
  installMockTauriInternals();
  seedDemoEnvironment();
  const params = new URLSearchParams(window.location.search);
  const demo = normalizeDemoParam(params.get("demo"));
  if (demo) {
    seedCuratedSessions();
    seedInitialTheme(params.get("theme"));
  }
  window.setTimeout(() => notifyParentReady(demo ?? undefined), 800);
}

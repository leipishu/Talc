import { installMockTauriInternals, notifyParentReady } from "./bridge";
import { seedDemoEnvironment } from "./seedEnv";
import { seedCuratedSessions } from "./seedSessions";

export { openDemoWorkspace } from "./openDemo";

function normalizeDemoParam(raw: string | null): "blog" | "notes" | "simple" | null {
  if (raw === "blog" || raw === "notes" || raw === "simple") return raw;
  if (raw === "1") return "notes";
  return null;
}

/** 浏览器环境启动桥：在 App 与 store 模块加载前调用。
 *  - 安装内存版 Tauri IPC 与事件总线，让 Git、站点、导出等面板走真实 UI；
 *  - 准备虚拟文件库、快照、书签、配置；
 *  - 带 `?demo=blog|notes|simple` 时用精心排好的初始会话直接落地。 */
export function installBrowserDemo(): void {
  installMockTauriInternals();
  seedDemoEnvironment();
  const demo = normalizeDemoParam(new URLSearchParams(window.location.search).get("demo"));
  if (demo) {
    seedCuratedSessions();
    if (demo === "simple") {
      window.localStorage.setItem(
        "talc.settings.v2",
        JSON.stringify({ appearance: { theme: "dark" } }),
      );
    }
  }
  window.setTimeout(() => notifyParentReady(demo ?? undefined), 800);
}

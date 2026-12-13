import { baseName } from "./paths";
import type { WorkspaceEntry } from "./workspaces";

/** 迁移种子要读的两个键。这里只读字符串、不 import 对应模块：
 *  笔记整块是按需加载的，不能因为启动台把笔记拖进首屏。
 *
 *  这个模块只在「还没有任何历史」时被动态加载一次，所以它不参与启动包，
 *  也不影响笔记首屏的依赖闭包。 */
const SESSIONS_KEY = "talc.sessions.v3";
const NOTES_KEY = "talc.notes.workspace.v1";

/** 把当前两个模式的根与笔记库接过来，作为第一次升级的起点。 */
export function seedWorkspaces(): WorkspaceEntry[] {
  const out: WorkspaceEntry[] = [];
  const now = Date.now();
  seedSessions(out, now);
  seedNotes(out, now);
  return out;
}

function seedSessions(out: WorkspaceEntry[], now: number): void {
  try {
    const raw = JSON.parse(window.localStorage.getItem(SESSIONS_KEY) ?? "{}") as Record<
      string,
      unknown
    >;
    for (const mode of ["blog", "simple"] as const) {
      const session = raw[mode] as
        { root?: unknown; tabs?: unknown; docPath?: unknown } | undefined;
      if (!session) continue;
      if (mode === "simple") {
        // 简单模式的单位是文件：种子里记那一篇，不记它所在的目录
        const doc = typeof session.docPath === "string" ? session.docPath : "";
        if (!doc) continue;
        out.push({
          mode,
          root: doc,
          name: baseName(doc),
          lastUsed: now - out.length * 60_000,
          pinned: false,
          lastDoc: doc,
          tabs: 1,
        });
        continue;
      }
      if (typeof session.root !== "string" || !session.root) continue;
      out.push({
        mode,
        root: session.root,
        name: baseName(session.root),
        lastUsed: now - out.length * 60_000,
        pinned: false,
        lastDoc: typeof session.docPath === "string" ? session.docPath : "",
        tabs: Array.isArray(session.tabs) ? session.tabs.length : 0,
      });
    }
  } catch {
    // 坏数据就当没有：启动台可以空着，重建成本只是重新打开一次
  }
}

function seedNotes(out: WorkspaceEntry[], now: number): void {
  try {
    const raw = JSON.parse(window.localStorage.getItem(NOTES_KEY) ?? "null") as {
      vault?: unknown;
      tabs?: unknown;
    } | null;
    if (!raw || typeof raw.vault !== "string" || !raw.vault) return;
    out.push({
      mode: "notes",
      root: raw.vault,
      name: baseName(raw.vault),
      lastUsed: now - out.length * 60_000,
      pinned: false,
      lastDoc: "",
      tabs: raw.tabs && typeof raw.tabs === "object" ? Object.keys(raw.tabs).length : 0,
    });
  } catch {
    // 同上
  }
}

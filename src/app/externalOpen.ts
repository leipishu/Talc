/** 从系统里双击 `.md` 进来的路径。
 *
 *  两条来源（见 `src-tauri/src/open_files.rs`）：冷启动排队，前端画完第一帧来取；
 *  已经在跑的时候由单实例插件推事件。两条最后都落到 `openPaths`。
 *
 *  打开策略按"这篇属于谁"分三档：
 *  1. 在笔记库根里 → 交给笔记模式（它有自己的一套标签与索引）；
 *  2. 在某个模式的根里 → 切到那个模式再开；
 *  3. 都不在 → 把文件所在目录当成简单模式的工作区。绝不把库外的文件塞进
 *     正在编辑的仓库，否则文件树、Git 面板会指向一个不属于它的路径。
 */

import { listen } from "@tauri-apps/api/event";
import { t } from "../i18n";
import { isDesktop, takeOpenFiles } from "../ipc";
import { errorText } from "../notes/errors";
import { loadDocument } from "./document";
import { enterRoute } from "./modes/state";
import { currentMode, openDoc, sessions } from "./modes/store";
import { MODE_IDS, type ModeId } from "./modes/types";
import { openWorkspaceAt } from "./openWorkspace";
import { showToast } from "./store";

/** 与 Rust 侧 `open_files::EVENT` 同一个字符串。 */
const EVENT = "talc://open-files";

const MARKDOWN = /\.(md|markdown)$/i;

/** 路径比较统一按小写与 `/` 归一：Windows 盘符大小写不固定，`\` 与 `/` 混着来。 */
function normalize(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

function inside(root: string, path: string): boolean {
  const base = normalize(root);
  const target = normalize(path);
  return target === base || target.startsWith(`${base}/`);
}

function parentOf(path: string): string {
  const cut = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return cut > 0 ? path.slice(0, cut) : path;
}

function ownerOf(path: string): ModeId | null {
  for (const id of MODE_IDS) {
    const root = sessions[id].root;
    if (root && inside(root, path)) return id;
  }
  return null;
}

async function openOne(path: string): Promise<void> {
  if (!MARKDOWN.test(path)) return;

  // 笔记库优先：笔记模式有自己的标签与索引，塞进别的模式会读不出反链。
  // 库根存在笔记的配置里，不在 `ModeSession.root` 上，所以单独问一次。
  const { workspace } = await import("../notes/store/workspace");
  if (workspace.vault && inside(workspace.vault, path)) {
    if (currentMode() !== "notes") enterRoute("notes");
    const { loadInto } = await import("../notes/io");
    await loadInto(path);
    return;
  }

  const owner = ownerOf(path);
  if (owner) {
    if (owner !== currentMode()) enterRoute(owner);
    openDoc(path, await loadDocument(path));
    return;
  }

  await openWorkspaceAt("simple", parentOf(path));
  openDoc(path, await loadDocument(path));
}

async function openPaths(paths: string[]): Promise<void> {
  for (const path of paths) {
    try {
      await openOne(path);
    } catch (error) {
      // 一篇打不开不该连累后面的：报一次，继续下一篇
      showToast(t("toast.openFailed", { reason: errorText(error) }));
    }
  }
}

/** 首帧之后挂上：先监听再取队列，运行中推来的路径不会漏。 */
export function watchExternalOpen(): void {
  if (!isDesktop) return;
  void listen<string[]>(EVENT, (event) => {
    void openPaths(event.payload);
  });
  void takeOpenFiles()
    .then((paths) => openPaths(paths))
    .catch(() => undefined);
}

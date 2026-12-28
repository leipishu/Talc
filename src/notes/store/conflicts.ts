import { judgeDisk } from "../../app/diskChange";
import { showToast } from "../../app/store";
import { normalizeEol } from "../../doc/eol";
import { t } from "../../i18n";
import { isDesktop } from "../../ipc";
import type { FileStamp } from "../../ipc";
import { notesStamps } from "../../ipc/notes";
import { backupConflict, baseName, notePath, readNote } from "../fs";
import { saveTab } from "../io";
import { bumpFs } from "./status";
import { setTabSaved } from "./tabs";
import { setWorkspace, workspace } from "./workspace";

/** 外部改动检测：轮询打开着的文件的指纹。
 *
 *  没有文件监听时这是唯一可靠的做法——「保存 → 换工具再保存」不一定有事件。
 *  两秒一次，只看打开着的标签；桌面端才有指纹，浏览器预览直接跳过。 */

/** 把磁盘版本推进编辑器。重载模块按需加载：它的运行期依赖 @codemirror/state，
 *  静态引入会把约 16KB gzip 的 CodeMirror 状态包带进笔记首屏闭包。 */
async function pushDiskText(tabId: string, text: string): Promise<void> {
  const { applyDiskText } = await import("../editor/reload");
  applyDiskText(tabId, text, { addToHistory: false });
}

const POLL_MS = 2000;
const stamps = new Map<string, { mtime: number; size: number }>();
let timer: number | undefined;
let busy = false;

interface OpenTab {
  id: string;
  path: string;
  stale: boolean;
}

function openTabs(): OpenTab[] {
  return (
    Object.values(workspace.tabs)
      // 图片标签没有正文可比：读进来只会把二进制当成"外部改动"
      .filter((tab) => tab.kind === "note")
      .filter((tab): tab is typeof tab & { path: string } => Boolean(tab.path) && !tab.stale)
      .map((tab) => ({ id: tab.id, path: tab.path, stale: tab.stale }))
  );
}

async function checkTab(root: string, tab: OpenTab, stamp: FileStamp): Promise<void> {
  const prev = stamps.get(tab.path);
  stamps.set(tab.path, stamp);
  if (!prev || stamp.mtime === 0) return;
  if (prev.mtime === stamp.mtime && prev.size === stamp.size) return;

  const now = workspace.tabs[tab.id];
  if (!now) return;

  let disk: string;
  try {
    disk = normalizeEol(tab.path, await readNote(root, tab.path));
  } catch {
    return;
  }

  const verdict = judgeDisk({ disk, text: now.text, saved: now.saved, dirty: now.dirty });
  if (verdict === "same") {
    setWorkspace("tabs", tab.id, { saved: disk, dirty: false, external: false });
    return;
  }
  // 磁盘上就是我们上次写下的那一版：自动保存刚写完自己的盘，不是外部改动。
  // 只把误报的提示收掉，脏标记按用户的真实状态保留——写完盘之后可能又改了几笔。
  if (verdict === "self") {
    if (now.external) setWorkspace("tabs", tab.id, { external: false });
    return;
  }
  if (verdict === "conflict") {
    // 两边都改过：交给用户选，别自作主张覆盖
    setWorkspace("tabs", tab.id, { external: true });
    return;
  }

  setTabSaved(tab.id, disk);
  await pushDiskText(tab.id, disk);
  bumpFs();
  showToast(t("notes.toast.reloaded"));
}

async function poll(): Promise<void> {
  const root = workspace.vault;
  if (!root || busy || document.visibilityState === "hidden") return;

  const tabs = openTabs();
  if (tabs.length === 0) return;

  busy = true;
  try {
    // 标签里存的可能是相对路径（索引、搜索给的都是相对），统一补成绝对路径；
    // 一次 IPC 问完所有打开的文件，而不是每个标签一次往返。
    const list = await notesStamps(tabs.map((tab) => notePath(root, tab.path)));
    for (let index = 0; index < tabs.length; index += 1) {
      const stamp = list[index];
      if (!stamp) continue; // 被删/被占用，下一轮再说
      await checkTab(root, tabs[index], stamp);
    }
  } finally {
    busy = false;
  }
}

export function startConflictWatch(): void {
  if (!isDesktop || timer !== undefined) return;
  timer = window.setInterval(() => void poll(), POLL_MS);
}

export function stopConflictWatch(): void {
  if (timer === undefined) return;
  window.clearInterval(timer);
  timer = undefined;
}

/** 用户的选择：`local` 覆盖磁盘（先备份磁盘版本），`disk` 丢掉本地改动。 */
export async function resolveConflict(tabId: string, choice: "local" | "disk"): Promise<void> {
  const root = workspace.vault;
  const tab = workspace.tabs[tabId];
  if (!root || !tab?.path) return;

  if (choice === "disk") {
    try {
      const disk = normalizeEol(tab.path, await readNote(root, tab.path));
      setTabSaved(tabId, disk);
      await pushDiskText(tabId, disk);
      setWorkspace("tabs", tabId, { external: false });
      showToast(t("notes.toast.conflictLoaded"));
    } catch {
      showToast(t("notes.toast.openFailed", { reason: t("errors.file.not_found") }));
    }
    return;
  }

  try {
    const disk = normalizeEol(tab.path, await readNote(root, tab.path));
    const backup = await backupConflict(root, baseName(tab.path), disk);
    setWorkspace("tabs", tabId, { external: false, dirty: true });
    await saveTab(tabId);
    if (backup) showToast(t("notes.toast.conflictKept", { file: backup }));
  } catch {
    showToast(t("notes.toast.saveFailed", { reason: t("errors.file.unwritable") }));
  }
}

/** 测试与"换库"时清掉指纹，免得新库里的同名文件被判成外部改动。 */
export function forgetStamps(): void {
  stamps.clear();
}

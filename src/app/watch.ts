import { normalizeEol } from "../doc/eol";
import { t } from "../i18n";
import { fileStamp, isDesktop, readDocument, type FileStamp } from "../ipc";
import { judgeDisk } from "./diskChange";
import { currentMode, patch, reloadDoc, sessions } from "./modes/store";
import type { ModeId } from "./modes/types";
import { bumpFs, showToast } from "./store";

/** 外部改动检测：轮询文件指纹，比自己搭文件系统监听省事，也不会漏掉
 *  「保存 → 换工具再保存」这类没有事件的情况。2 秒一次，只查当前文档。 */
const POLL_MS = 2000;
const IGNORE_MS = 1500;

const stamps = new Map<string, FileStamp>();
/** 自己刚写过盘的路径在这段时间内不判定为外部改动。 */
const ignoreUntil = new Map<string, number>();

let timer: number | undefined;
let running = false;

export function noteStamp(path: string, stamp: FileStamp): void {
  stamps.set(path, stamp);
}

export function markSaved(path: string): void {
  ignoreUntil.set(path, Date.now() + IGNORE_MS);
}

/** 换文档 / 删除 / 改名时清掉旧记录，免得新文件被旧指纹判成"变过"。 */
export function forgetStamp(path: string | null): void {
  if (!path) return;
  stamps.delete(path);
  ignoreUntil.delete(path);
}

/** 当前该盯的文件；条件不满足就返回 null。 */
function watchTarget(): { id: ModeId; path: string } | null {
  const id = currentMode();
  if (!id) return null;

  const path = sessions[id].docPath;
  if (!path || !isDesktop) return null;
  if (typeof document !== "undefined" && document.visibilityState === "hidden") return null;
  if ((ignoreUntil.get(path) ?? 0) > Date.now()) return null;
  return { id, path };
}

/** 指纹没变就什么都不做。 */
async function fingerprintChanged(path: string): Promise<boolean> {
  const next = await fileStamp(path);
  const prev = stamps.get(path);
  stamps.set(path, next);

  // 首次拿到指纹只做记录；文件被删掉（mtime 0）不自动处理
  if (!prev || next.mtime === 0) return false;
  return prev.mtime !== next.mtime || prev.size !== next.size;
}

/** 磁盘内容变了之后的分流：内容一致就清掉脏标记，否则按有没有本地改动决定重载还是提示。 */
function applyDiskChange(id: ModeId, path: string, disk: string): void {
  const now = sessions[id];
  if (now.docPath !== path) return;

  // 判据与笔记模式共用一份：`disk === saved` 说明这是自动保存自己的写盘，
  // 缓冲比磁盘新不代表有人在外面改过文件，不该弹冲突条。
  const verdict = judgeDisk({ disk, text: now.text, saved: now.saved, dirty: now.dirty });
  if (verdict === "same") {
    patch(id, { saved: disk, dirty: false, external: false });
    return;
  }
  if (verdict === "self") {
    if (now.external) patch(id, { external: false });
    return;
  }
  if (verdict === "conflict") {
    patch(id, { external: true });
    showToast(t("toast.external"));
    return;
  }

  reloadDoc(path, disk);
  patch(id, { scroll: now.scroll });
  bumpFs();
  showToast(t("toast.reloaded"));
}

async function poll(): Promise<void> {
  if (running) return;
  const target = watchTarget();
  if (!target) return;

  running = true;
  try {
    if (await fingerprintChanged(target.path)) {
      applyDiskChange(
        target.id,
        target.path,
        normalizeEol(target.path, await readDocument(target.path)),
      );
    }
  } catch {
    // 文件被删、被独占锁住都先跳过，下一次轮询再说
  } finally {
    running = false;
  }
}

export function startWatching(): void {
  if (timer !== undefined) return;
  timer = window.setInterval(() => void poll(), POLL_MS);
}

export function stopWatching(): void {
  if (timer === undefined) return;
  window.clearInterval(timer);
  timer = undefined;
}

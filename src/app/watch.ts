import { normalizeEol } from "../doc/eol";
import { pathKey, samePath } from "./paths";
import { rememberEncoding } from "../doc/encoding";
import { t } from "../i18n";
import { isDesktop, readDocumentEncoded, type FileStamp } from "../ipc";
import { notesStamps } from "../ipc/notes";
import { judgeDisk } from "./diskChange";
import { currentMode, patchTabFields, reloadDoc, sessions } from "./modes/store";
import { MODE_IDS, type ModeId, type TabState } from "./modes/types";
import { bumpFs, showToast } from "./store";

/** 外部改动检测：一次批量指纹 IPC 覆盖当前模式所有打开标签（含分屏与后台标签）。
 *  没有文件监听时这是唯一可靠的做法——「保存 → 换工具再保存」不一定有事件。
 *  2 秒一轮；自己刚写盘的路径在 IGNORE_MS 内跳过。 */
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

/** 最近一次已知的磁盘指纹：保存时拿它做预期 mtime 校验。 */
export function currentStamp(path: string): FileStamp | undefined {
  return stamps.get(path);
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

interface WatchTarget {
  id: ModeId;
  tabId: string;
  path: string;
}

/** 当前该盯的标签：当前模式下所有有路径、已补读、非虚拟的打开标签。 */
function watchTargets(): WatchTarget[] {
  const id = currentMode();
  if (!id || !isDesktop) return [];
  if (typeof document !== "undefined" && document.visibilityState === "hidden") return [];
  const now = Date.now();
  return sessions[id].tabs
    .filter(
      (tab): tab is TabState & { path: string } =>
        Boolean(tab.path) &&
        !tab.stale &&
        !tab.virtual &&
        (ignoreUntil.get(tab.path ?? "") ?? 0) <= now,
    )
    .map((tab) => ({ id, tabId: tab.id, path: tab.path }));
}

/** 磁盘内容变了之后的分流：内容一致就清掉脏标记，否则按有没有本地改动决定重载还是提示。 */
function applyDiskChange(id: ModeId, tabId: string, path: string, disk: string): void {
  const tab = sessions[id].tabs.find((item) => item.id === tabId);
  if (!tab || !samePath(tab.path, path)) return;

  // 判据与笔记模式共用一份：`disk === saved` 说明这是自动保存自己的写盘，
  // 缓冲比磁盘新不代表有人在外面改过文件，不该弹冲突条。
  const verdict = judgeDisk({ disk, text: tab.text, saved: tab.saved, dirty: tab.dirty });
  if (verdict === "same") {
    patchTabFields(id, tabId, { saved: disk, dirty: false, external: false });
    return;
  }
  if (verdict === "self") {
    if (tab.external) patchTabFields(id, tabId, { external: false });
    return;
  }
  if (verdict === "conflict") {
    // 已经标过冲突就不重复弹 toast，避免每轮轮询刷一次
    if (tab.external) return;
    patchTabFields(id, tabId, { external: true });
    showToast(t("toast.external"));
    return;
  }

  reloadDoc(path, disk);
  if (samePath(sessions[id].docPath, path)) patchTabFields(id, tabId, { scroll: tab.scroll });
  bumpFs();
  showToast(t("toast.reloaded"));
}

/** 清掉已经不在任何模式打开标签里的指纹与过期忽略项：
 *  长期运行下开过很多文件，不清理会让两张表随访问过的路径无限增长。 */
function pruneStamps(): void {
  const open = new Set<string>();
  for (const id of MODE_IDS) {
    for (const tab of sessions[id].tabs) if (tab.path) open.add(pathKey(tab.path));
  }
  for (const key of stamps.keys()) if (!open.has(pathKey(key))) stamps.delete(key);
  const now = Date.now();
  for (const [key, until] of ignoreUntil) if (until <= now) ignoreUntil.delete(key);
}

/** 一轮轮询：批量取指纹，只对指纹变化且读取成功的路径推进基线并分流。 */
async function poll(): Promise<void> {
  if (running) return;
  pruneStamps();
  const targets = watchTargets();
  if (targets.length === 0) return;

  running = true;
  try {
    const list = await notesStamps(targets.map((item) => item.path));
    for (let index = 0; index < targets.length; index += 1) {
      const target = targets[index];
      const next = list[index];
      // 被删 / 被占用（mtime 0）或拿不到指纹：保留旧基线，下一轮再试
      if (!target || !next || next.mtime === 0) continue;
      const prev = stamps.get(target.path);
      if (!prev) {
        stamps.set(target.path, next);
        continue;
      }
      if (prev.mtime === next.mtime && prev.size === next.size) continue;

      let disk: string;
      try {
        const decoded = await readDocumentEncoded(target.path);
        rememberEncoding(target.path, decoded.encoding);
        disk = normalizeEol(target.path, decoded.text);
      } catch {
        continue;
      }
      stamps.set(target.path, next);
      applyDiskChange(target.id, target.tabId, target.path, disk);
    }
  } catch {
    // 整批 IPC 失败（例如切库瞬间）：下一轮再试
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

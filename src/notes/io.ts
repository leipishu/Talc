import { produce } from "solid-js/store";
import { t } from "../i18n";
import { showToast } from "../app/store";
import { normalizeEol, restoreEol } from "../doc/eol";
import { isDesktop } from "../ipc";
import { clearViews } from "./editor/cache";
import { codeOf } from "./errors";
import { baseName, chooseVault, readNote, writeNote } from "./fs";
import { createLeaf } from "./layout/layoutTree";
import { bumpFs, setSaving } from "./store/status";
import { openNote, setTabSaved } from "./store/tabs";
import { newId, persistNow, setWorkspace, workspace } from "./store/workspace";

/** 打开一个库：标签与布局重置，编辑器缓存销毁（旧库的视图不该留在内存里）。
 *
 *  清标签必须走 produce：`setWorkspace({ tabs: {} })` 对对象是合并语义，少掉的
 *  键不会消失，旧库的标签记录会留下来继续被外部改动轮询——换库之后还会去读
 *  上一个库的文件。 */
export function openVault(root: string): void {
  clearViews();
  const leaf = createLeaf(newId("leaf"));
  setWorkspace(
    produce((state) => {
      state.vault = root;
      state.layout = leaf;
      state.tabs = {};
      state.activeLeaf = leaf.id;
    }),
  );
  persistNow();
  bumpFs();
}

export async function pickVault(): Promise<void> {
  try {
    const root = await chooseVault();
    if (!root) return;
    openVault(root);
    if (!isDesktop) showToast(t("notes.toast.demo"));
  } catch (error) {
    showToast(t("notes.toast.openFailed", { code: codeOf(error) }));
  }
}

export async function loadInto(path: string): Promise<void> {
  const root = workspace.vault;
  if (!root) return;

  try {
    const raw = await readNote(root, path);
    openNote(path, normalizeEol(path, raw));
  } catch (error) {
    showToast(t("notes.toast.openFailed", { code: codeOf(error) }));
  }
}

/** 已经提示过"文件不见了"的标签，避免每次切回来都弹一次。 */
const warned = new Set<string>();

/** 恢复出来的干净标签只有路径，正文要按需补读。 */
export async function ensureTabText(tabId: string): Promise<void> {
  const tab = workspace.tabs[tabId];
  const root = workspace.vault;
  if (!tab || !root || !tab.stale || !tab.path) return;

  try {
    const raw = await readNote(root, tab.path);
    warned.delete(tabId);
    setTabSaved(tabId, normalizeEol(tab.path, raw));
  } catch {
    // 文件被删或被占用：保留 stale，下次切换时再试；先告诉用户一次，
    // 否则编辑器会一直是一张白纸，看起来像"打不开"。
    // 不能标成 external——那是"磁盘上被别的程序改过"的意思，会弹出一条
    // 让人更困惑的冲突提示，而这里根本没有可对比的两个版本。
    if (!warned.has(tabId)) {
      warned.add(tabId);
      showToast(t("notes.toast.missing", { name: baseName(tab.path) }));
    }
  }
}

/** 启动后把其余欠正文的标签补完，切过去就不用等。三路并发，不抢首帧。 */
export function hydrateRest(): void {
  const pending = Object.values(workspace.tabs)
    .filter((tab) => tab.stale && tab.path !== null)
    .map((tab) => tab.id);
  if (pending.length === 0) return;

  const run = async (): Promise<void> => {
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < pending.length) {
        const id = pending[cursor++];
        if (id) await ensureTabText(id);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  };

  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(() => void run(), { timeout: 800 });
  } else {
    window.setTimeout(() => void run(), 120);
  }
}

const timers = new Map<string, number>();

/** 停止输入后再写盘。1.2s 足够短，用户感知不到；比每键一次 IPC 便宜两个数量级。 */
export function scheduleSave(tabId: string): void {
  const prev = timers.get(tabId);
  if (prev !== undefined) window.clearTimeout(prev);
  timers.set(
    tabId,
    window.setTimeout(() => {
      timers.delete(tabId);
      void saveTab(tabId);
    }, 1200),
  );
}

export async function saveTab(tabId: string): Promise<void> {
  const tab = workspace.tabs[tabId];
  const root = workspace.vault;
  if (!tab || !root || !tab.path || !tab.dirty) return;

  const text = tab.text;
  setSaving(true);
  try {
    await writeNote(root, tab.path, restoreEol(tab.path, text));
    const now = workspace.tabs[tabId];
    if (!now) return;
    // 写入期间用户又改了：只更新已保存版本，脏标记留着
    if (now.text === text) setTabSaved(tabId, text);
    else setWorkspace("tabs", tabId, { saved: text, dirty: true });
  } catch (error) {
    showToast(t("notes.toast.saveFailed", { code: codeOf(error) }));
  } finally {
    setSaving(false);
  }
}

export function flushSaves(): void {
  for (const [tabId, timer] of timers) {
    window.clearTimeout(timer);
    void saveTab(tabId);
  }
  timers.clear();
}

/** 新建笔记：`未命名.md`、`未命名 2.md`…，挑第一个没被占用的名字。
 *  `dir` 是目标目录（右键目录新建），不给就建在库根。 */

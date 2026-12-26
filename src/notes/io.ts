import { produce } from "solid-js/store";
import { recordWriting } from "../app/activity";
import { recordWorkspace } from "../app/workspaces";
import { t } from "../i18n";
import { showToast } from "../app/store";
import { normalizeEol, restoreEol } from "../doc/eol";
import { createLoader } from "../editor/kit/loader";
import { isDesktop } from "../ipc";
import { spanAsync } from "../perf/marks";
import { clearViews } from "./editor/cache";
import { errorText } from "./errors";
import { baseName, chooseNote, chooseVault, readNote, readNoteEncoded, writeNote } from "./fs";
import { isImagePath } from "../editor/assets";
import { isDemoVault } from "./demo";
import { createLeaf } from "../layout/layoutTree";
import { bumpIndex } from "./index/state";
import { bumpFs, setSaving } from "./store/status";
import { openImage, openNote, registerCloseTabSaver, setTabSaved } from "./store/tabs";
import { newId, persistNow, setWorkspace, workspace } from "./store/workspace";
import { notesConfig } from "./store/config";
import { markOnboardingDone } from "./onboarding/store";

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
  // 库级配置里的状态栏开关跟着库走；换库时恢复成这个库的偏好
  setWorkspace("statusBar", notesConfig().statusBar);
  persistNow();
  recordWorkspace("notes", root, { tabs: 0 });
  bumpFs();
}

export async function pickVault(): Promise<void> {
  try {
    const root = await chooseVault();
    if (!root) return;
    openVault(root);
    markOnboardingDone();
    if (!isDesktop) showToast(t("notes.toast.demo"));
  } catch (error) {
    showToast(t("notes.toast.openFailed", { reason: errorText(error) }));
  }
}

/** 从系统对话框打开一篇库外的笔记：与博客的"打开文件"对齐。
 *  浏览器预览里没有文件系统，给一条提示而不是让对话框静默失败。 */
export async function pickNote(): Promise<void> {
  if (!isDesktop) {
    showToast(t("notes.toast.demo"));
    return;
  }
  try {
    const path = await chooseNote();
    if (path) await loadInto(path);
  } catch (error) {
    showToast(t("notes.toast.openFailed", { reason: errorText(error) }));
  }
}

export async function loadInto(
  path: string,
  options: { leafId?: string; force?: boolean } = {},
): Promise<void> {
  const root = workspace.vault;
  if (!root) return;

  try {
    // 图片按图片打开：二进制读成字符串既是乱码，也可能一次读进几十兆
    if (isImagePath(path)) {
      openImage(path, options.leafId, options.force);
      return;
    }
    const decoded = await spanAsync("notes:open", () => readNoteEncoded(root, path));
    openNote(
      path,
      normalizeEol(path, decoded.text),
      options.leafId,
      options.force,
      decoded.encoding,
    );
    recordWorkspace("notes", root, {
      lastDoc: path,
      tabs: Object.keys(workspace.tabs).length,
    });
  } catch (error) {
    showToast(t("notes.toast.openFailed", { reason: errorText(error) }));
  }
}

/** 已经提示过"文件不见了"的标签，避免每次切回来都弹一次。 */
const warned = new Set<string>();

/** 补读链路：博客与笔记共用 `editor/kit/loader`，这里只提供笔记的会话适配。
 *  键是标签 id；读盘要库根，所以放在读函数里取，换库之后自然指向新库。 */
const loader = createLoader(
  {
    path: (tabId) => workspace.tabs[tabId]?.path ?? null,
    stale: (tabId) => workspace.tabs[tabId]?.stale === true,
    text: (tabId) => workspace.tabs[tabId]?.text ?? "",
    apply: (tabId, text) => {
      const tab = workspace.tabs[tabId];
      // 只回填仍在等待补读、且期间没被本地改过的标签
      if (!tab || !tab.stale || tab.dirty) return;
      warned.delete(tabId);
      setTabSaved(tabId, text);
    },
    fail: (tabId, path) => {
      // 保留 stale：下次切换或重开文件会自动重试。不能标成 external——
      // 那是"磁盘上被别的程序改过"的意思，这里根本没有可对比的两个版本。
      if (warned.has(tabId)) return;
      warned.add(tabId);
      showToast(t("notes.toast.missing", { name: baseName(path) }));
    },
  },
  async (path) => {
    const root = workspace.vault;
    if (!root) throw new Error("vault is not open");
    return normalizeEol(path, await readNote(root, path));
  },
);

/** 恢复出来的干净标签只有路径，正文要按需补读。 */
export async function ensureTabText(tabId: string): Promise<void> {
  await loader.load(tabId);
}

/** 启动后把其余欠正文的标签补完，切过去就不用等。不抢首帧。 */
export function hydrateRest(): void {
  loader.rest(Object.keys(workspace.tabs));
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
    }, notesConfig().autosaveDelayMs),
  );
}

export async function saveTab(tabId: string): Promise<boolean> {
  const tab = workspace.tabs[tabId];
  const root = workspace.vault;
  if (!tab || !root || !tab.path) return true;
  if (!tab.dirty) return true;
  // 正文还没从磁盘补读回来：这时写盘等于拿一张白纸覆盖原文件。
  // 关闭时遇 stale 脏标签同样不写，返回 false 由调用方决定是否保留标签。
  if (tab.stale) return false;

  const text = tab.text;
  setSaving(true);
  try {
    await writeNote(root, tab.path, restoreEol(tab.path, text), tab.encoding);
    recordWriting("notes", root, tab.saved, tab.text);
    // 示例库没有文件监听：保存之后自己叫一声，面板与补全才会跟上
    if (isDemoVault(root)) bumpIndex();
    const now = workspace.tabs[tabId];
    if (!now) return true;
    // 写入期间用户又改了：只更新已保存版本，脏标记留着
    if (now.text === text) setTabSaved(tabId, text);
    else setWorkspace("tabs", tabId, { saved: text, dirty: true });
    return true;
  } catch (error) {
    showToast(t("notes.toast.saveFailed", { reason: errorText(error) }));
    return false;
  } finally {
    setSaving(false);
  }
}

/** 关标签前把防抖窗口里攒着的正文写完；写盘期间又敲了字就补写一轮（最多 3 轮）。
 *  任何一轮写失败或最后仍脏都返回 false，宁可不关也不丢字。 */
async function flushForClose(tabId: string): Promise<boolean> {
  const pending = timers.get(tabId);
  if (pending !== undefined) {
    window.clearTimeout(pending);
    timers.delete(tabId);
  }
  for (let round = 0; round < 3; round++) {
    const ok = await saveTab(tabId);
    if (!ok) return false;
    if (!workspace.tabs[tabId]?.dirty) return true;
  }
  return !workspace.tabs[tabId]?.dirty;
}

registerCloseTabSaver(flushForClose);

export function flushSaves(): void {
  for (const [tabId, timer] of timers) {
    window.clearTimeout(timer);
    void saveTab(tabId);
  }
  timers.clear();
}

/** 新建笔记：`未命名.md`、`未命名 2.md`…，挑第一个没被占用的名字。
 *  `dir` 是目标目录（右键目录新建），不给就建在库根。 */

import { errorText } from "../notes/errors";
import { open, save } from "@tauri-apps/plugin-dialog";
import { touchLastmod } from "../doc/frontmatter";
import { forgetEol, normalizeEol, restoreEol } from "../doc/eol";
import { t } from "../i18n";
import {
  createNote,
  fileStamp,
  isDesktop,
  readDocument,
  renamePath,
  trashPath,
  writeDocument,
  type FileStamp,
} from "../ipc";
import type { LeafId, SplitSide } from "./modes/types";
import {
  currentMode,
  focusPane,
  openDoc,
  openInSplit,
  paneTab,
  patch,
  reloadDoc,
  replaceDocIn,
  retargetPath,
  sessions,
  setTabSaved,
  setTabScroll,
  tabScroll,
} from "./modes/store";
import { absoluteOf } from "./paths";
import { recordWriting } from "./activity";
import { recordWorkspace } from "./workspaces";
import { ignoreTalcDir } from "./vaultIgnore";
import { bumpFs, refreshGit, showToast } from "./store";
import { refreshVault } from "./vault";
import { markSaved, noteStamp } from "./watch";
import { forgetSnapshot, rememberSnapshot, snapshotOf } from "./snapshots";
import { loadTabText } from "./hydrate";

const MARKDOWN = { name: "Markdown", extensions: ["md", "markdown", "mdx", "txt"] };

/** 读一篇文档：统一换行，并把指纹记下来交给监视器比对。 */
export async function loadDocument(path: string): Promise<string> {
  const raw = await readDocument(path);
  const text = normalizeEol(path, raw);
  rememberSnapshot(path, text);
  void fileStamp(path)
    .then((stamp) => noteStamp(path, stamp))
    .catch(() => undefined);
  return text;
}

export async function openFile(): Promise<void> {
  const id = currentMode();
  if (!id) return;
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }
  // 多选：一次可以开多个标签
  const picked = await open({ multiple: true, directory: false, filters: [MARKDOWN] });
  const paths = typeof picked === "string" ? [picked] : Array.isArray(picked) ? picked : [];
  if (paths.length === 0) return;

  try {
    // 多选时并发读：一次系统调用一次往返，串行读十篇就是十次等待
    const contents = await Promise.all(paths.map((path) => loadDocument(path)));
    paths.forEach((path, index) => {
      openDoc(path, contents[index]);
    });
    recordWorkspace(id, sessions[id].root, {
      lastDoc: sessions[id].docPath ?? paths[paths.length - 1],
      tabs: sessions[id].tabs.length,
    });
    showToast(t("toast.opened"));
  } catch (error) {
    showToast(t("toast.openFailed", { reason: errorText(error) }));
  }
}

export async function saveFile(): Promise<void> {
  const id = currentMode();
  if (!id) return;
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }

  // 保存跟着焦点栏：在主栏写就存主栏那一篇，在副栏写就存副栏那一篇
  const pane = focusPane(id);
  const tabId = paneTab(id, pane);
  // 恢复出来的标签可能还没补读完正文：先读回来，否则会把空文档写进磁盘
  if (tabId) await loadTabText(id, tabId);
  const tab = tabId ? sessions[id].tabs.find((item) => item.id === tabId) : null;
  if (!tab) return;
  // 补读失败（文件被删、被独占）：宁可这次不存，也不能拿空串覆盖
  if (tab.stale === true) {
    showToast(t("toast.openFailed", { reason: t("toast.stale") }));
    return;
  }

  let target = tab.path;
  if (!target) {
    const picked = await save({ filters: [MARKDOWN], defaultPath: "未命名.md" });
    if (!picked) return;
    target = picked;
  }

  const current = tab.text;
  const previous = snapshotOf(target) ?? current;
  const next = current === previous ? current : touchLastmod(current);

  try {
    await writeDocument(target, restoreEol(target, next));
    rememberSnapshot(target, next);
    if (next !== current) replaceDocIn(pane, next);
    setTabSaved(id, tabId, { path: target, text: next });
    markSaved(target);
    // 另存为会换路径：历史里「上次停在哪一篇」跟着更新
    recordWorkspace(id, sessions[id].root, {
      lastDoc: target,
      tabs: sessions[id].tabs.length,
    });
    void fileStamp(target)
      .then((stamp) => noteStamp(target, stamp))
      .catch(() => undefined);
    recordWriting(previous, next);
    // 存盘会改 git 变更列表，也会让「未保存」标记消失
    refreshGit();
    bumpFs();
    showToast(t("toast.saved"));
  } catch (error) {
    showToast(t("toast.saveFailed", { reason: errorText(error) }));
  }
}

export async function openFolder(): Promise<void> {
  const id = currentMode();
  if (!id) return;
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }
  const picked = await open({ directory: true, multiple: false });
  if (typeof picked !== "string") return;
  patch(id, { root: picked });
  recordWorkspace(id, picked, { tabs: sessions[id].tabs.length });
  ignoreTalcDir(picked);
}

/** 面板给过来的路径可能是仓库相对路径（文章库就是），落到文件系统前先补成绝对路径。 */
export function resolvePath(path: string): string {
  const id = currentMode();
  const root = id ? sessions[id].root : null;
  if (!root) return path;
  const normalized = path.replace(/\\/g, "/");
  const base = root.replace(/\\/g, "/").replace(/\/+$/, "");
  if (normalized === base || normalized.startsWith(`${base}/`)) return path;
  return absoluteOf(root, path);
}

/** 面板点开文件时统一走这里，避免每处各写一遍 try/catch。 */
export async function readInto(input: string): Promise<void> {
  const path = resolvePath(input);
  try {
    const content = await loadDocument(path);
    openDoc(path, content);
  } catch (error) {
    showToast(t("toast.openFailed", { reason: errorText(error) }));
  }
}

/** 从侧栏拖进某一栏：靠边就开分屏，落在正文中间就正常打开。
 *  读盘是异步的，但落点在松手那一刻就定了，慢一拍也不会落错地方。 */
export async function readIntoPane(
  input: string,
  pane: LeafId,
  side: SplitSide | null,
): Promise<void> {
  const path = resolvePath(input);
  try {
    const content = await loadDocument(path);
    const id = currentMode();
    if (!id) return;
    if (side) openInSplit(id, path, content, pane, side);
    else openDoc(path, content, pane);
  } catch (error) {
    showToast(t("toast.openFailed", { reason: errorText(error) }));
  }
}

/** 外部改动后的重载：保留滚动位置，撤销栈会重置（内容已经是别人的了）。 */
export async function reloadFromDisk(path: string): Promise<boolean> {
  try {
    const content = await loadDocument(path);
    const id = currentMode();
    // 滚动位置挂在标签上：重载会重建编辑器状态，重载完再放回去
    const tabId = id ? paneTab(id, focusPane(id)) : "";
    const scroll = id ? tabScroll(id, tabId) : 0;
    reloadDoc(path, content);
    if (id) setTabScroll(id, tabId, scroll);
    return true;
  } catch (error) {
    showToast(t("toast.openFailed", { reason: errorText(error) }));
    return false;
  }
}

/** 侧栏 / 文章库新建文件时共用的命名规则：没写扩展名就补 .md。 */
export function withMd(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "";
  return /\.[a-z0-9]+$/i.test(trimmed) ? trimmed : `${trimmed}.md`;
}

/** 在当前仓库根目录新建一个空文件，成功后刷新目录树。 */
export async function newNote(name: string): Promise<string | null> {
  const id = currentMode();
  const root = id ? sessions[id].root : null;
  if (!id || !root) {
    showToast(t("toast.noVault"));
    return null;
  }
  const file = withMd(name);
  if (!file) return null;

  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  const path = `${root}${separator}${file}`;
  try {
    await createNote(path, `# ${file.replace(/\.md$/i, "")}\n\n`);
    refreshVault();
    showToast(t("toast.created"));
    return path;
  } catch (error) {
    showToast(t("toast.createFailed", { reason: errorText(error) }));
    return null;
  }
}

/** 改名：只换最后一段，目录不动。 */
export async function renameFile(input: string, nextName: string): Promise<boolean> {
  const file = withMd(nextName);
  if (!file) return false;

  const from = resolvePath(input);
  const separator = from.includes("\\") ? "\\" : "/";
  const dir = from.slice(0, from.lastIndexOf(separator) + 1);
  const to = `${dir}${file}`;
  if (to === from) return true;

  try {
    await renamePath(from, to);
    // 改名要连标签上的路径一起改，否则那个标签下次保存会写到旧路径
    retargetPath(from, to);
    const snapshot = snapshotOf(from);
    if (snapshot !== undefined) {
      rememberSnapshot(to, snapshot);
      forgetSnapshot(from);
    }
    forgetEol(from);
    refreshVault();
    showToast(t("toast.renamed"));
    return true;
  } catch (error) {
    showToast(t("toast.renameFailed", { reason: errorText(error) }));
    return false;
  }
}

/** 删除 = 移进仓库根的 .talc/trash，随时能捞回来。 */
export async function trashFile(input: string): Promise<void> {
  const id = currentMode();
  const root = id ? sessions[id].root : null;
  if (!root) return;

  const path = resolvePath(input);
  try {
    await trashPath(root, path);
    // 文件已经进回收站，对应标签没有继续存在的理由
    retargetPath(path, null);
    forgetSnapshot(path);
    forgetEol(path);
    refreshVault();
    showToast(t("toast.trashed"));
  } catch (error) {
    showToast(t("toast.deleteFailed", { reason: errorText(error) }));
  }
}

export type { FileStamp };

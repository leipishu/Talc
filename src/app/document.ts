import { codeOf, errorText } from "../notes/errors";
import { cancelAutosave } from "./autosave";
import { open, save } from "@tauri-apps/plugin-dialog";
import { touchLastmod } from "../doc/frontmatter";
import { forgetEol, rememberEol, restoreEol } from "../doc/eol";
import { setPreparedImages, assetPrefixesOf, assetRootOf } from "../editor/assets";
import { setPreparedCanvas } from "../ext/hydrate";
import { prewarmBlocks } from "../ext/prewarm";
import { t } from "../i18n";
import {
  createNote,
  fileStamp,
  isDesktop,
  renamePath,
  trashPath,
  writeDocument,
  type FileStamp,
} from "../ipc";
import { prepareDocument, forgetDocument } from "../ipc/open";
import type { LeafId, ModeId, SplitSide, TabState } from "./modes/types";
import { collectLeaves } from "../layout/layoutTree";
import {
  applySavedLastmodIn,
  currentMode,
  focusPane,
  isVirtualTab,
  openDoc,
  openInSplit,
  paneTab,
  patch,
  patchTabFields,
  reloadDoc,
  resetRoot,
  retargetPath,
  samePath,
  sessions,
  setTabSaved,
  setTabScroll,
  tabScroll,
} from "./modes/store";
import { absoluteOf, parentOf } from "./paths";
import { recordWriting } from "./activity";
import { historyOf, recordWorkspace } from "./workspaces";
import { ignoreTalcDir } from "./vaultIgnore";
import { bumpFs, refreshGit, showToast } from "./store";
import { refreshVault } from "./vault";
import { currentStamp, markSaved, noteStamp } from "./watch";
import { forgetSnapshot, rememberSnapshot, snapshotOf } from "./snapshots";
import { loadTabText } from "./hydrate";
import { writeGuardFor } from "./diskChange";

export const MARKDOWN_FILTER = { name: "Markdown", extensions: ["md", "markdown", "mdx", "txt"] };

/** 读一篇文档：单次 Rust 往返拿到归一化正文 + 指纹 + 图片落点 + 扩展块清单。
 *
 *  换行归一、指纹、图片探测原本是「一次 IPC + 主线程全量扫描 + 又一次 IPC」，
 *  现在都在 Rust 里一次算完。前端只把结果记进各自的缓存，不做解析。
 *
 *  `rootOverride` 给简单模式用：它按文件打开，每篇的相对资源基准是文件自己的
 *  父目录，不能等会话上的派生 root 先切换——多选跨目录时更是各算各的。 */
export async function loadDocument(path: string, rootOverride?: string): Promise<string> {
  // 根从会话同步取：换库后 Editor 的 createEffect 可能还没跑，assetRootOf() 仍是旧值。
  const id = currentMode();
  const root = rootOverride ?? ((id ? sessions[id].root : "") || assetRootOf());
  const prepared = await prepareDocument(path, root, assetPrefixesOf());
  const text = prepared.text;
  rememberEol(path, prepared.eol);
  noteStamp(path, prepared.stamp);
  setPreparedImages(prepared.images);
  setPreparedCanvas(prepared.canvas);
  // 公式 / 图表是 JS 渲染器，Rust 只给清单；空闲时预加载模块并填缓存，
  // 滚动到这些块时不再等首次 import + 渲染。
  prewarmBlocks(prepared.blocks);
  rememberSnapshot(path, text);
  return text;
}

/** 保存的两种调用方式：显式保存（Ctrl+S / 存盘按钮）与自动保存。
 *
 *  自动保存多三条约束：不弹提示、不写 `lastmod`、没有路径就直接放弃。
 *  按 `modeId` + `tabId` 指定存哪一篇——自动保存的定时器挂在标签上，等它
 *  触发时焦点可能已经换到另一栏，甚至已经切到别的模式了。 */
export interface SaveOptions {
  auto?: boolean;
  modeId?: ModeId;
  tabId?: string;
}

/** 这一篇现在能不能存。
 *
 *  补读失败（文件被删、被独占）一律不存：宁可这一次不写，也不能拿空串覆盖。
 *  自动保存另有两条：没有路径不弹「另存为」，改动已被撤销回去就白写一次。 */
function canSave(tab: TabState, auto: boolean): boolean {
  if (tab.stale === true) {
    if (!auto) showToast(t("toast.openFailed", { reason: t("toast.stale") }));
    return false;
  }
  if (!auto) return true;
  return Boolean(tab.path) && tab.dirty;
}

/** 未命名文档的第一次保存：让用户挑位置。取消返回 null。 */
async function pickTarget(): Promise<string | null> {
  const picked = await save({ filters: [MARKDOWN_FILTER], defaultPath: "未命名.md" });
  return picked ?? null;
}

/** 取要存的那一篇。补读链路先跑完，否则恢复出来的空标签会被当成正文写回去。 */
async function tabToSave(id: ModeId, tabId: string): Promise<TabState | null> {
  if (!tabId) return null;
  await loadTabText(id, tabId);
  return sessions[id].tabs.find((item) => item.id === tabId) ?? null;
}

interface SavePlan {
  id: ModeId;
  tabId: string;
  target: string;
  current: string;
  previous: string;
  next: string;
}

/** 视图还停在保存那一篇时把 touchLastmod 的改动回填进去（不碰并发输入）。 */
function applyWrittenLastmod(id: ModeId, tabId: string, current: string, next: string): void {
  if (next === current) return;
  const leaf = collectLeaves(sessions[id].layout).find((item) => item.active === tabId)?.id;
  if (leaf) applySavedLastmodIn(id, leaf, tabId, current, next);
}

/** 写盘 + 回填：标签、快照、外部改动监视器、git 变更一起更新。
 *  显式保存与自动保存共用这一段，差别只在提示与历史记录。 */
async function writeBack(plan: SavePlan, auto: boolean): Promise<void> {
  const { id, tabId, target, current, previous, next } = plan;
  try {
    // 已知指纹优先；首次保存（另存为等）现查一次，把写入绑定到当前磁盘版本
    const expectedMtime = currentStamp(target)?.mtime ?? (await fileStamp(target)).mtime;
    const guard = writeGuardFor({
      modeId: id,
      root: sessions[id].root,
      target,
      expectedMtime,
    });
    const stamp = await writeDocument(target, restoreEol(target, next), guard);
    // 落盘后正文变了，Rust 侧的预取缓存必须失效，下次打开才不会读到旧文本。
    void forgetDocument(target).catch(() => undefined);
    rememberSnapshot(target, next);
    noteStamp(target, stamp);
    if (!auto) cancelAutosave(id, tabId);
    setTabSaved(id, tabId, { path: target, text: next });
    applyWrittenLastmod(id, tabId, current, next);
    markSaved(target);
    // 另存为会换路径：历史里「上次停在哪一篇」跟着更新
    if (!auto) {
      // 简单模式第一次存盘之后，根跟着文件走：相对图片要按它的目录解析
      if (id === "simple" && !samePath(sessions[id].root, parentOf(target))) {
        patch(id, { root: parentOf(target) });
      }
      recordWorkspace(id, historyOf(id, sessions[id].root, target), {
        lastDoc: target,
        tabs: sessions[id].tabs.length,
      });
    }
    recordWriting(id, historyOf(id, sessions[id].root, target), previous, next);
    // 存盘会改 git 变更列表，也会让「未保存」标记消失
    refreshGit();
    bumpFs();
    if (!auto) showToast(t("toast.saved"));
  } catch (error) {
    // 磁盘被外部改过：Rust 侧按预期 mtime 拒写，转成冲突条让用户选重载或保留本地
    if (codeOf(error) === "file.changed") {
      patchTabFields(id, tabId, { external: true });
      showToast(t("toast.external"));
      return;
    }
    showToast(t("toast.saveFailed", { reason: errorText(error) }));
  }
}

export async function saveFile(options: SaveOptions = {}): Promise<void> {
  const id = options.modeId ?? currentMode();
  if (!id) return;
  const auto = options.auto === true;
  if (!isDesktop) {
    if (!auto) showToast(t("toast.noFs"));
    return;
  }

  // 保存跟着焦点栏：在主栏写就存主栏那一篇，在副栏写就存副栏那一篇
  const tabId = options.tabId ?? paneTab(id, focusPane(id));
  // 虚拟标签没有磁盘正文：Ctrl+S 在这里是空操作，不弹「已保存」的假提示
  if (isVirtualTab(id, tabId)) return;
  const tab = await tabToSave(id, tabId);
  if (!tab || !canSave(tab, auto)) return;

  // 自动保存走到这里一定有路径：`canSave` 已经拦掉了未命名文档
  const target = tab.path ?? (await pickTarget());
  if (!target) return;

  const current = tab.text;
  const previous = snapshotOf(target) ?? current;
  // `lastmod` 是发布元数据，只在显式保存时更新：自动保存每两秒改一次
  // front-matter，既往撤销栈里塞一步，也让「没动过」的文档凭空产生差异。
  const next = auto || current === previous ? current : touchLastmod(current);

  await writeBack({ id, tabId, target, current, previous, next }, auto);
}

/** 换文件夹：旧根下打开的标签全部关掉，再进新根。
 *
 *  换根之前先把攒着的改动写完——写盘是异步的，根一换标签就没了，
 *  晚到的那次写入找不到标签只能放弃。没有路径的新文档没法自动存，
 *  只能问一次：悄悄丢掉别人写下的字，是这里唯一不能接受的失败。
 *
 *  返回 false 表示用户取消，调用方应保持原样（连模式都不切）。
 *  同一个文件夹再点一次不算"换"：不清标签，只刷新历史。
 *
 *  简单模式不通过这里换根：它按文件打开，`root` 是活动标签父目录的派生值
 *  （见 `modes/state.projectLeaf` 与 `openFiles.openSimpleFile`）。这里只保留
 *  兼容分支——万一从旧入口调进来，也只同步解析基准，绝不清标签。 */
export async function switchRoot(mode: ModeId, root: string): Promise<boolean> {
  if (samePath(sessions[mode].root, root)) {
    if (mode !== "simple") recordWorkspace(mode, root, { tabs: sessions[mode].tabs.length });
    return true;
  }

  if (mode === "simple") {
    patch(mode, { root });
    // 删除文件同样会把回收站写进 `<根>/.talc/`
    ignoreTalcDir(root);
    return true;
  }

  const dirty = sessions[mode].tabs.filter((tab) => tab.dirty && tab.path && !tab.virtual);
  await Promise.all(dirty.map((tab) => saveFile({ auto: true, modeId: mode, tabId: tab.id })));
  // 存不下去的（未命名、或刚写失败）只能让用户拍板
  if (sessions[mode].tabs.some((tab) => tab.dirty && !tab.virtual)) {
    if (!window.confirm(t("tab.switchRootDirty"))) return false;
  }

  resetRoot(mode, root);
  recordWorkspace(mode, root, { tabs: 0 });
  // 删除文件同样会把回收站写进 `<根>/.talc/`
  ignoreTalcDir(root);
  return true;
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
  await switchRoot(id, picked);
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

import { hasMessage, t } from "../../../i18n";
import type { MessageKey } from "../../../i18n";
import {
  coversAssign,
  coversAssignMany,
  coversConfig,
  coversDelete,
  coversRemove,
  coversRename,
  coversResize,
  coversSetConfig,
  coversUndo,
  type CoverDeleteResult,
  type CoverRenameResult,
  type CoverResizeResult,
  type ArticleCover,
  type CoverAssignItem,
  type CoverIndex,
  type CoverPatchResult,
} from "../../../ipc";
import { reloadFromDisk } from "../../../app/document";
import { sessions } from "../../../app/modes/store";
import { showActionToast, showToast } from "../../../app/store";
import { loadCovers } from "./coverStore";

/** 封面写回的前端编排：脏缓冲拦截、写入后的索引与编辑器刷新、撤销提示。 */

export function articleAbs(root: string, relative: string): string {
  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  return `${root}${separator}${relative}`;
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").toLowerCase();
}

/** 文章是否在博客模式里开着且有未保存修改。 */
export function isDirtyArticle(root: string, relative: string): boolean {
  const target = normalizePath(articleAbs(root, relative));
  return sessions.blog.tabs.some(
    (tab) => tab.dirty && tab.path !== null && normalizePath(tab.path) === target,
  );
}

function isOpenArticle(root: string, relative: string): boolean {
  const target = normalizePath(articleAbs(root, relative));
  return sessions.blog.tabs.some((tab) => tab.path !== null && normalizePath(tab.path) === target);
}

/** 写盘之后：重扫索引；文章开着就按磁盘重载，避免编辑器里还是旧封面。 */
export async function refreshAfterWrite(root: string, article: string): Promise<void> {
  await loadCovers(root, true);
  if (isOpenArticle(root, article)) await reloadFromDisk(articleAbs(root, article));
}

export function refuseText(reason: string | null): string {
  const key = `covers.refuse.${reason ?? "other"}`;
  return hasMessage(key) ? t(key as MessageKey) : t("covers.writeFailed");
}

/** 组内第一个可表单写回的封面字段（非点分路径）。 */
export function writableField(index: CoverIndex, article: ArticleCover): string | null {
  const group = index.groups.find((item) => item.id === article.group);
  const fields = group?.cover_fields ?? ["cover"];
  const flat = fields.find((field) => !field.includes("."));
  return flat ?? null;
}

export async function assignOne(
  root: string,
  article: ArticleCover,
  field: string,
  value: string,
): Promise<CoverPatchResult> {
  if (isDirtyArticle(root, article.path)) {
    return { article: article.path, applied: false, line: null, reason: "dirty", backup: null };
  }
  const result = await coversAssign(root, article.path, field, value);
  if (result.applied) {
    await refreshAfterWrite(root, article.path);
    if (result.backup) {
      const backup = result.backup;
      showActionToast(
        t("covers.applied", { title: article.title || article.path }),
        t("covers.undo"),
        () => void undoOne(root, backup),
      );
    }
  }
  return result;
}

export async function removeOne(
  root: string,
  article: ArticleCover,
  field: string,
): Promise<CoverPatchResult> {
  if (isDirtyArticle(root, article.path)) {
    return { article: article.path, applied: false, line: null, reason: "dirty", backup: null };
  }
  const result = await coversRemove(root, article.path, field);
  if (result.applied) {
    await refreshAfterWrite(root, article.path);
    if (result.backup) {
      const backup = result.backup;
      showActionToast(
        t("covers.removed", { title: article.title || article.path }),
        t("covers.undo"),
        () => void undoOne(root, backup),
      );
    }
  }
  return result;
}

export async function undoOne(root: string, backup: string): Promise<void> {
  try {
    const article = await coversUndo(root, backup);
    await refreshAfterWrite(root, article);
    showToast(t("covers.undone"));
  } catch {
    showToast(t("covers.writeFailed"));
  }
}

export interface AssignOutcome {
  applied: string[];
  failed: { article: string; reason: string }[];
  backups: string[];
}

/** 批量分配：逐条写回，返回成功文章、失败原因与可撤销的备份列表。 */
export async function assignMany(
  root: string,
  index: CoverIndex,
  paths: string[],
  value: string,
): Promise<AssignOutcome> {
  const items: CoverAssignItem[] = [];
  const failed: { article: string; reason: string }[] = [];
  for (const path of paths) {
    const article = index.articles.find((item) => item.path === path);
    if (!article) {
      failed.push({ article: path, reason: "bad_article" });
      continue;
    }
    const field = writableField(index, article);
    if (!field) {
      failed.push({ article: path, reason: "nested" });
      continue;
    }
    if (isDirtyArticle(root, article.path)) {
      failed.push({ article: path, reason: "dirty" });
      continue;
    }
    items.push({ article: path, field, value });
  }
  const results = items.length > 0 ? await coversAssignMany(root, items) : [];
  const applied: string[] = [];
  const backups: string[] = [];
  for (const result of results) {
    if (result.applied) {
      applied.push(result.article);
      if (result.backup) backups.push(result.backup);
    } else {
      failed.push({ article: result.article, reason: result.reason ?? "other" });
    }
  }
  await loadCovers(root, true);
  for (const article of applied) {
    if (isOpenArticle(root, article)) await reloadFromDisk(articleAbs(root, article));
  }
  if (applied.length > 0) {
    showActionToast(
      t("covers.assignDone", { count: applied.length }),
      t("covers.undo"),
      () => void undoMany(root, backups),
    );
  }
  return { applied, failed, backups };
}

async function undoMany(root: string, backups: string[]): Promise<void> {
  try {
    const articles: string[] = [];
    for (const backup of backups) articles.push(await coversUndo(root, backup));
    await loadCovers(root, true);
    for (const article of articles) {
      if (isOpenArticle(root, article)) await reloadFromDisk(articleAbs(root, article));
    }
    showToast(t("covers.undone"));
  } catch {
    showToast(t("covers.writeFailed"));
  }
}

/** 固定 / 取消固定文章使用的封面文件夹：改 `.talc/covers.json` 的 pins，再重扫索引。 */
export async function togglePin(
  root: string,
  article: ArticleCover,
  folder: string | null,
): Promise<void> {
  try {
    const config = await coversConfig(root);
    const pins = { ...config.pins };
    if (folder) pins[article.path] = folder;
    else delete pins[article.path];
    await coversSetConfig(root, { ...config, pins });
    await loadCovers(root, true);
    showToast(folder ? t("covers.pinned") : t("covers.unpinned"));
  } catch {
    showToast(t("covers.writeFailed"));
  }
}

/** 自定义站点开关：把页面纳入 / 移出封面管理，写回扫描组配置后重扫。 */
export async function setIncludePages(
  root: string,
  groupIds: string[],
  next: boolean,
): Promise<void> {
  try {
    const config = await coversConfig(root);
    const groups = config.groups.map((group) =>
      groupIds.includes(group.id) ? { ...group, include_pages: next } : group,
    );
    await coversSetConfig(root, { ...config, groups });
    await loadCovers(root, true);
  } catch {
    showToast(t("covers.writeFailed"));
  }
}

/** 把后端错误码翻成用户文案；没有对应文案就退回通用失败提示。 */
export function errorText(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (code && hasMessage(`errors.${code}`)) return t(`errors.${code}` as MessageKey);
  return t("covers.writeFailed");
}

async function refreshAfterMany(root: string, articles: string[]): Promise<void> {
  await loadCovers(root, true);
  for (const article of articles) {
    if (isOpenArticle(root, article)) await reloadFromDisk(articleAbs(root, article));
  }
}

/** 删除封面：成功后刷新索引、重载受影响的文章，并提示清理了多少篇。 */
export async function deleteCoverFile(root: string, path: string): Promise<CoverDeleteResult> {
  const result = await coversDelete(root, path);
  if (result.deleted) {
    const articles = result.cleared.map((item) => item.article);
    await refreshAfterMany(root, articles);
    showToast(
      articles.length > 0
        ? t("covers.deleted", { count: articles.length })
        : t("covers.deletedUnused"),
    );
  }
  return result;
}

/** 重命名封面：成功后刷新索引并重载引用它的文章。 */
export async function renameCoverFile(
  root: string,
  path: string,
  name: string,
): Promise<CoverRenameResult> {
  const result = await coversRename(root, path, name);
  if (result.renamed) {
    const articles = result.updated.map((item) => item.article);
    await refreshAfterMany(root, articles);
    showToast(
      t("covers.renamed", {
        name: result.new_path.split("/").pop() ?? name,
        count: articles.length,
      }),
    );
  }
  return result;
}

/** 调整封面大小：成功后刷新索引（缩略图带修订号绕开缓存）。 */
export async function resizeCoverFile(
  root: string,
  path: string,
  width: number,
  height: number,
): Promise<CoverResizeResult> {
  const result = await coversResize(root, path, width, height);
  await loadCovers(root, true);
  showToast(t("covers.resized", { width, height }));
  return result;
}

/** 保存本站的标准封面大小到 `.talc/covers.json`。 */
export async function saveStandardSize(root: string, width: number, height: number): Promise<void> {
  const config = await coversConfig(root);
  await coversSetConfig(root, { ...config, standard_size: { width, height } });
  await loadCovers(root, true);
  showToast(t("covers.standardSaved"));
}

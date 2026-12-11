import { invoke } from "@tauri-apps/api/core";
import type { Stamp as FileStamp } from "./bindings/Stamp";
import type { Node as VaultNode } from "./bindings/Node";
import type { ObsidianProfile } from "./bindings/ObsidianProfile";
import type { TrashEntry } from "./bindings/TrashEntry";
import type { SiteProfile } from "./bindings/SiteProfile";
import type { Article } from "./bindings/Article";
import type { Issue } from "./bindings/Issue";
import type { ArticleSearch } from "./bindings/ArticleSearch";
import type { Section } from "./bindings/Section";
import type { ConfigEntry } from "./bindings/ConfigEntry";
import type { ConfigFileInfo } from "./bindings/ConfigFileInfo";
import type { PatchResult } from "./bindings/PatchResult";
import type { SiteIssue } from "./bindings/SiteIssue";
import type { DataFile } from "./bindings/DataFile";
import type { InstallResult } from "./bindings/InstallResult";
import type { DevCommand } from "./bindings/DevCommand";
import type { DevStatus } from "./bindings/DevStatus";
import type { ThemeInfo } from "./bindings/ThemeInfo";
import type { SiteScript } from "./bindings/SiteScript";
import type { NewSite } from "./bindings/NewSite";
import type { NewSiteOptions } from "./bindings/NewSiteOptions";
import { requireDesktop } from "./desktop";

export { isDesktop, DesktopOnlyError } from "./desktop";
export * from "./assoc";
export * from "./git";

export type { Node as VaultNode } from "./bindings/Node";

export type { SiteProfile } from "./bindings/SiteProfile";

/** 站点画像的组成部分：内容根、配置文件清单、目录描述符规则、分类法。 */
export type { ContentRoot } from "./bindings/ContentRoot";

export type { RootKind } from "./bindings/RootKind";

export type { ConfigFile } from "./bindings/ConfigFile";

export type { ConfigFormat } from "./bindings/ConfigFormat";

export type { ConfigRole } from "./bindings/ConfigRole";

export type { ParseMode } from "./bindings/ParseMode";

export type { SectionRules } from "./bindings/SectionRules";

export type { BundleRule } from "./bindings/BundleRule";

export type { Taxonomy } from "./bindings/Taxonomy";

export type { ArticleKind } from "./bindings/ArticleKind";

export type { Article } from "./bindings/Article";

export type { Issue } from "./bindings/Issue";

/** 文件指纹：外部编辑器改过文件之后，这两项至少有一个变。 */
export type { Stamp as FileStamp } from "./bindings/Stamp";

/** 回收站条目。`original` 是删除时在库里的相对路径。 */
export type { TrashEntry } from "./bindings/TrashEntry";

export async function readDocument(path: string): Promise<string> {
  requireDesktop();
  return invoke<string>("read_document", { path });
}

export async function writeDocument(path: string, content: string): Promise<void> {
  requireDesktop();
  await invoke("write_document", { path, content });
}

export async function fileStamp(path: string): Promise<FileStamp> {
  requireDesktop();
  return invoke<FileStamp>("file_stamp", { path });
}

/** 交给系统默认浏览器打开，不在 WebView 里跳转。 */
export async function openExternal(url: string): Promise<void> {
  requireDesktop();
  await invoke("open_external", { url });
}

export async function listTree(path: string, depth = 4): Promise<VaultNode[]> {
  requireDesktop();
  return invoke<VaultNode[]>("list_tree", { path, depth });
}

export async function createNote(path: string, content: string): Promise<void> {
  requireDesktop();
  await invoke("create_note", { path, content });
}

export async function createDir(path: string): Promise<void> {
  requireDesktop();
  await invoke("create_dir", { path });
}

/** 在系统文件管理器里定位这个文件（Windows 选中，macOS 用 Finder 指出）。 */
export async function revealPath(path: string): Promise<void> {
  requireDesktop();
  await invoke("reveal_path", { path });
}

export async function renamePath(from: string, to: string): Promise<void> {
  requireDesktop();
  await invoke("rename_path", { from, to });
}

/** 删除 = 移进仓库根的 .talc/trash，返回新位置。 */
export async function trashPath(root: string, path: string): Promise<string> {
  requireDesktop();
  return invoke<string>("trash_path", { root, path });
}

/** 落一张附件（base64，可带 data: 前缀），返回相对库根的路径。 */
export type { ObsidianProfile } from "./bindings/ObsidianProfile";

/** 只读探测 Obsidian 配置；没有 .obsidian 时 found=false。 */
export async function probeObsidian(root: string): Promise<ObsidianProfile> {
  requireDesktop();
  return invoke<ObsidianProfile>("notes_probe_obsidian", { root });
}

export async function saveAttachment(
  root: string,
  name: string,
  data: string,
  dir?: string,
): Promise<string> {
  requireDesktop();
  return invoke<string>("save_attachment", { root, name, data, dir });
}

/** 覆盖磁盘前先备份磁盘版本，返回备份的相对路径。 */
export async function writeConflict(root: string, name: string, content: string): Promise<string> {
  requireDesktop();
  return invoke<string>("write_conflict", { root, name, content });
}

export async function listTrash(root: string): Promise<TrashEntry[]> {
  requireDesktop();
  return invoke<TrashEntry[]>("list_trash", { root });
}

/** 恢复一条，返回落回的位置（原位被占时自动加序号）。 */
export async function restoreTrash(root: string, path: string): Promise<string> {
  requireDesktop();
  return invoke<string>("restore_trash", { root, path });
}

export async function purgeTrash(root: string, path: string): Promise<void> {
  requireDesktop();
  await invoke("purge_trash", { root, path });
}

export async function emptyTrash(root: string): Promise<void> {
  requireDesktop();
  await invoke("empty_trash", { root });
}

export async function detectSite(path: string): Promise<SiteProfile | null> {
  requireDesktop();
  return invoke<SiteProfile | null>("detect_site", { path });
}

/** 按框架脚手架建一个站点。目标目录里已经有站点时后端拒绝（`site.exists`）。 */
export type { NewSite } from "./bindings/NewSite";

export type { NewSiteOptions } from "./bindings/NewSiteOptions";

export async function siteCreate(options: NewSiteOptions): Promise<NewSite> {
  requireDesktop();
  return invoke<NewSite>("site_create", { options });
}

export async function listArticles(path: string): Promise<Article[]> {
  requireDesktop();
  return invoke<Article[]>("list_articles", { path });
}

/** 目录分节：标题与顺序来自 `_index.md` / `_category_.yml` / `index.md`。
 *  树序返回（父在子前），同层按 `order`。 */
export type { Section } from "./bindings/Section";

export async function listSections(path: string): Promise<Section[]> {
  requireDesktop();
  return invoke<Section[]>("site_sections", { path });
}

/** 配置字典 + 仓库里的真实取值。只读；写回走另一条带备份的路径。 */
export type { ConfigEntry } from "./bindings/ConfigEntry";

/** 一个键在文件里的形状：标量 / 列表 / 块（带子键）/ 没有。 */
export type { ConfigShape } from "./bindings/ConfigShape";

export type { ConfigFieldView } from "./bindings/ConfigFieldView";

export type { ConfigKind } from "./bindings/ConfigKind";

export type { Risk } from "./bindings/Risk";

export async function siteConfig(path: string): Promise<ConfigEntry[]> {
  requireDesktop();
  return invoke<ConfigEntry[]>("site_config", { path });
}

/** 改一个标量：后端只替换命中的那一行，写前备份到 `.talc/backup`。 */
export type { PatchResult } from "./bindings/PatchResult";

export async function sitePatchConfig(
  path: string,
  file: string,
  key: string,
  value: string,
): Promise<PatchResult> {
  requireDesktop();
  return invoke<PatchResult>("site_patch_config", { path, file, key, value });
}

/** 全部配置文件：主配置、主题配置、数据表、翻译表、侧栏与 schema。
 *  代码编辑器按这份清单工作——它同时是写回的白名单。 */
export type { ConfigFileInfo } from "./bindings/ConfigFileInfo";

export async function siteConfigFiles(path: string): Promise<ConfigFileInfo[]> {
  requireDesktop();
  return invoke<ConfigFileInfo[]>("site_config_files", { path });
}

/** 读一份配置的原文。只认清单里的文件。 */
export async function siteReadConfig(path: string, file: string): Promise<string> {
  requireDesktop();
  return invoke<string>("site_read_config", { path, file });
}

/** 整份写回配置原文：写前备份，内容没变则不写。 */
export async function siteWriteConfig(
  path: string,
  file: string,
  text: string,
): Promise<PatchResult> {
  requireDesktop();
  return invoke<PatchResult>("site_write_config", { path, file, text });
}

/** 一条博客搜索命中。一行一条：一篇最多返回一处（正文优先，其次标题与字段）。 */
export type { ArticleHit } from "./bindings/ArticleHit";

export type { ArticleSearch } from "./bindings/ArticleSearch";

/** 查询语法：裸词搜标题 / 正文 / 标签 / 路径，`key:value` 过滤 front-matter，
 *  `-` 取反。解析在 `talc-site::search_articles`，前端不再复制一份。 */
export async function searchArticles(
  root: string,
  query: string,
  limit = 200,
): Promise<ArticleSearch> {
  requireDesktop();
  return invoke<ArticleSearch>("search_articles", { path: root, query, limit });
}

export async function newArticle(
  path: string,
  title: string,
  date: string,
  dir?: string,
  draft = true,
): Promise<string> {
  requireDesktop();
  return invoke<string>("new_article", { path, title, date, dir, draft });
}

export type { DataFile } from "./bindings/DataFile";

export type { DataEntry } from "./bindings/DataEntry";

export type { DataField } from "./bindings/DataField";

/** 数据表：`tags.yml` / `authors.yml` / `data/*.yaml`，按「条目 → 字段」读。 */
export async function siteData(path: string): Promise<DataFile[]> {
  requireDesktop();
  return invoke<DataFile[]>("site_data", { path });
}

/** 改数据表里的一个字段。列表形式（`- name: x`）会返回 `read_only`。 */
export async function sitePatchData(
  path: string,
  file: string,
  entry: string,
  field: string,
  value: string,
): Promise<PatchResult> {
  requireDesktop();
  return invoke<PatchResult>("site_patch_data", { path, file, entry, field, value });
}

export type { ThemeInfo } from "./bindings/ThemeInfo";

export type { ThemeSource } from "./bindings/ThemeSource";

/** 已装主题：目录型可删，npm 型只能换，代码型只提示。 */
export async function siteThemes(path: string): Promise<ThemeInfo[]> {
  requireDesktop();
  return invoke<ThemeInfo[]>("site_themes", { path });
}

/** 换主题：只改配置里的一行。 */
export async function siteThemeSwitch(path: string, name: string): Promise<PatchResult> {
  requireDesktop();
  return invoke<PatchResult>("site_theme_switch", { path, name });
}

/** 删主题：移进回收站，返回它在回收站里的相对路径。 */
export async function siteThemeRemove(path: string, name: string): Promise<string> {
  requireDesktop();
  return invoke<string>("site_theme_remove", { path, name });
}

export type { InstallResult } from "./bindings/InstallResult";

export type { JobEvent } from "./bindings/JobEvent";

export type { JobState } from "./bindings/JobState";

/** 机器上有没有 git。没有就别让安装按钮假装能用。 */
export async function siteGitAvailable(): Promise<boolean> {
  requireDesktop();
  return invoke<boolean>("site_git_available");
}

/** 取消正在跑的安装 / 更新任务。 */
export async function siteThemeCancel(job: number): Promise<boolean> {
  requireDesktop();
  return invoke<boolean>("site_theme_cancel", { job });
}

/** 装主题：git 克隆到 `themes/<name>`，成功后写 `theme:`。 */
export async function siteThemeInstall(
  path: string,
  repo: string,
  target: string,
): Promise<InstallResult> {
  requireDesktop();
  return invoke<InstallResult>("site_theme_install", { path, repo, target });
}

/** 更新主题：`git pull --ff-only`，本地改过就失败。 */
export async function siteThemeUpdate(path: string, name: string): Promise<InstallResult> {
  requireDesktop();
  return invoke<InstallResult>("site_theme_update", { path, name });
}

export type { DevStatus } from "./bindings/DevStatus";

export type { DevState } from "./bindings/DevState";

export type { DevCommand } from "./bindings/DevCommand";

/** 站点该跑的开发命令；识别不出框架或没有脚本时给 null。 */
export async function devCommand(path: string): Promise<DevCommand | null> {
  requireDesktop();
  return invoke<DevCommand | null>("dev_command", { path });
}

/** 这个站点能跑的命令清单：装依赖、构建、清理、发布…… */
export type { SiteScript } from "./bindings/SiteScript";

export type { ScriptKind } from "./bindings/ScriptKind";

export async function siteScripts(path: string): Promise<SiteScript[]> {
  requireDesktop();
  return invoke<SiteScript[]>("site_scripts", { path });
}

/** 跑一条命令：后台任务，输出走 `site://task` 事件，取消用 `siteThemeCancel`。 */
export async function devRunTask(path: string, id: string): Promise<InstallResult> {
  requireDesktop();
  return invoke<InstallResult>("dev_run_task", { path, id });
}

/** 启动开发服务器。状态变化走 `dev://status` 事件，别用返回值轮询。 */
export async function devStart(path: string): Promise<DevStatus> {
  requireDesktop();
  return invoke<DevStatus>("dev_start", { path });
}

export async function devStop(path: string): Promise<DevStatus> {
  requireDesktop();
  return invoke<DevStatus>("dev_stop", { path });
}

export async function devStatus(path: string): Promise<DevStatus> {
  requireDesktop();
  return invoke<DevStatus>("dev_status", { path });
}

/** 这个地址允不允许被 iframe 框。禁止时改用系统浏览器。 */
export async function devFrameBlocked(url: string): Promise<boolean> {
  requireDesktop();
  return invoke<boolean>("dev_frame_blocked", { url });
}

/** 预览的转发地址：iframe 指向它，站点本身不用改。
 *
 *  为什么要转发：iframe 与站点跨源，`location.href` / `reload()` 都会被拦掉，
 *  应用不知道用户点进了哪一页；转发之后路径在代理那一层看得见。 */
export async function previewProxy(url: string): Promise<string> {
  requireDesktop();
  return invoke<string>("preview_proxy", { url });
}

/** 代理记住的最后一个页面路径（含查询串）。「重新加载」用它回到原处。 */
export async function previewPath(): Promise<string> {
  requireDesktop();
  return invoke<string>("preview_path");
}

/** 最近 500 行输出。 */
export async function devLog(path: string): Promise<string[]> {
  requireDesktop();
  return invoke<string[]>("dev_log", { path });
}

export type { SiteIssue } from "./bindings/SiteIssue";

/** 站点级检查：描述符冲突、引用未定义。单文档检查见 `checkDocument`。 */
export async function siteCheck(path: string): Promise<SiteIssue[]> {
  requireDesktop();
  return invoke<SiteIssue[]>("site_check", { path });
}

export async function checkDocument(path: string | null, source: string): Promise<Issue[]> {
  requireDesktop();
  return invoke<Issue[]>("check_document", { path, source });
}

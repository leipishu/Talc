import { invoke } from "@tauri-apps/api/core";
import { requireDesktop } from "./desktop";
import type { CoverConfig } from "./bindings/CoverConfig";
import type { CoverIndex } from "./bindings/CoverIndex";
import type { CoverImage } from "./bindings/CoverImage";
import type { CoverPatchResult } from "./bindings/CoverPatchResult";
import type { CoverAssignItem } from "./bindings/CoverAssignItem";

/** 博客封面：扫描组规则与封面索引。读接口在前，写回 frontmatter 的命令随后补齐。 */

export type { ArticleCover } from "./bindings/ArticleCover";
export type { CoverCandidate } from "./bindings/CoverCandidate";
export type { CoverFolderInfo } from "./bindings/CoverFolderInfo";
export type { CoverImage } from "./bindings/CoverImage";
export type { CoverIndex } from "./bindings/CoverIndex";
export type { CoverAssignItem } from "./bindings/CoverAssignItem";
export type { CoverConfig } from "./bindings/CoverConfig";
export type { CoverPatchResult } from "./bindings/CoverPatchResult";
export type { CoverKind } from "./bindings/CoverKind";
export type { CoverRef } from "./bindings/CoverRef";
export type { CoverStatus } from "./bindings/CoverStatus";
export type { FolderScore } from "./bindings/FolderScore";
export type { GroupInfo } from "./bindings/GroupInfo";
export type { RemoteCover } from "./bindings/RemoteCover";
export type { RemotePolicy } from "./bindings/RemotePolicy";
export type { ScanGroup } from "./bindings/ScanGroup";
export type { ScoreReason } from "./bindings/ScoreReason";

/** 扫描封面索引：文章封面、封面文件夹图片、推荐文件夹与图床引用。只读。 */
export async function coversScan(root: string): Promise<CoverIndex> {
  requireDesktop();
  return invoke<CoverIndex>("covers_scan", { root });
}

/** 把一张候选封面（站点路径或图床 URL）写进某篇文章的封面字段。行级补丁 + 写前备份。 */
export async function coversAssign(
  root: string,
  article: string,
  field: string,
  value: string,
): Promise<CoverPatchResult> {
  requireDesktop();
  return invoke<CoverPatchResult>("covers_assign", { root, article, field, value });
}

/** 批量写入封面字段（「分配给文章」）。逐条执行，失败项带回原因码。 */
export async function coversAssignMany(
  root: string,
  items: CoverAssignItem[],
): Promise<CoverPatchResult[]> {
  requireDesktop();
  return invoke<CoverPatchResult[]>("covers_assign_many", { root, items });
}

/** 移除某篇文章的封面字段（只清 frontmatter，不删图片文件）。 */
export async function coversRemove(
  root: string,
  article: string,
  field: string,
): Promise<CoverPatchResult> {
  requireDesktop();
  return invoke<CoverPatchResult>("covers_remove", { root, article, field });
}

/** 按写前备份还原文章，返回被还原的相对路径。 */
export async function coversUndo(root: string, backup: string): Promise<string> {
  requireDesktop();
  return invoke<string>("covers_undo", { root, backup });
}

/** 把一张本地图片复制进封面文件夹，重名自动加序号。 */
export async function coversImport(
  root: string,
  from: string,
  folder: string,
): Promise<CoverImage> {
  requireDesktop();
  return invoke<CoverImage>("covers_import", { root, from, folder });
}

/** 当前生效的扫描组规则；没有规则文件时返回按站点画像推导的默认分组。 */
export async function coversConfig(root: string): Promise<CoverConfig> {
  requireDesktop();
  return invoke<CoverConfig>("covers_config", { root });
}

/** 校验并保存扫描组规则到 `.talc/covers.json`，返回规范化后的结果。 */
export async function coversSetConfig(root: string, config: CoverConfig): Promise<CoverConfig> {
  requireDesktop();
  return invoke<CoverConfig>("covers_set_config", { root, config });
}

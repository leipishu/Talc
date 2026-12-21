import { invoke } from "@tauri-apps/api/core";
import { requireDesktop } from "./desktop";
import type { CoverIndex } from "./bindings/CoverIndex";

/** 博客封面：扫描组规则与封面索引。读接口在前，写回 frontmatter 的命令随后补齐。 */

export type { ArticleCover } from "./bindings/ArticleCover";
export type { CoverCandidate } from "./bindings/CoverCandidate";
export type { CoverConfig } from "./bindings/CoverConfig";
export type { CoverFolderInfo } from "./bindings/CoverFolderInfo";
export type { CoverImage } from "./bindings/CoverImage";
export type { CoverIndex } from "./bindings/CoverIndex";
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

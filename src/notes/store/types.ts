import type { ViewMode } from "../../app/modes/types";
import type { LayoutNode } from "../../layout/layoutTree";

export type RibbonId = "files" | "trash" | "search" | "tags" | "bookmarks" | "graph";
export type SideView = "files" | "trash" | "search" | "tags" | "bookmarks";
export type AsideView = "backlinks" | "outgoing" | "outline" | "props";

/** 一篇打开的笔记。干净标签不存正文：磁盘才是真相，恢复时按需补读。 */
export interface NotesTab {
  id: string;
  path: string | null;
  text: string;
  saved: string;
  dirty: boolean;
  stale: boolean;
  external: boolean;
  /** 与博客同一套视图模式：源码 / 混合 / 直观 */
  mode: ViewMode;
  /** 磁盘编码，保存时按它写回；默认 utf-8 */
  encoding: string;
  scroll: number;
  cursor: { anchor: number; head: number } | null;
  pinned: boolean;
  lastActive: number;
}

/** 源码模式的排版预览：开合与尺寸。与博客同构，只是不分主副栏。 */
export interface PreviewState {
  open: boolean;
  width: number;
  height: number;
}

export interface PanelState {
  open: boolean;
  width: number;
  view: string;
}

export interface NotesWorkspace {
  version: 1;
  vault: string | null;
  layout: LayoutNode;
  tabs: Record<string, NotesTab>;
  activeLeaf: string;
  left: PanelState;
  right: PanelState;
  preview: PreviewState;
  ribbon: RibbonId;
  statusBar: boolean;
}

export type { LayoutNode };

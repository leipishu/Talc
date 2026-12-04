import type { LayoutNode } from "../layout/layoutTree";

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
  /** 笔记只有两种编辑视图；阅读视图在 M1 加入 */
  mode: "live" | "source";
  scroll: number;
  cursor: { anchor: number; head: number } | null;
  pinned: boolean;
  lastActive: number;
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
  ribbon: RibbonId;
  statusBar: boolean;
}

export type { LayoutNode };

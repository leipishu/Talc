import type { Component } from "solid-js";

export type ModeId = "blog" | "notes" | "simple";
export type Route = "home" | ModeId;

/** 三种编辑模式：
 *  - source  源码：纯 markdown，等宽字体，无装饰
 *  - hybrid  混合：排版生效，标记保留但压暗
 *  - wysiwyg  所见即所得：标记隐藏，只留渲染结果（光标所在行临时露出）
 */
export type ViewMode = "source" | "hybrid" | "wysiwyg";

export const MODE_IDS: ModeId[] = ["blog", "notes", "simple"];

/** 一栏：主栏常驻，副栏只在分屏时存在。 */
export type Pane = "main" | "split";

/** 分屏方向：左 / 右 / 下。 */
export type SplitSide = "left" | "right" | "top" | "bottom";

/** 一个打开着的文件。切换标签只是换一份投影，编辑器状态按 id 单独存。
 *  group 决定它挂在哪个窗格：两栏是两组独立的标签，各有自己的标签条。 */
export interface TabState {
  id: string;
  path: string | null;
  text: string;
  saved: string;
  dirty: boolean;
  external: boolean;
  scroll: number;
  group: Pane;
  /** 这一篇自己的视图模式：同一栏的两篇可以一个源码一个直观。
   *  老会话没有这个字段，读的时候退回 `ModeSession.view`。 */
  view?: ViewMode;
  /** 光标位置：切回来落在原处，与笔记同构。只在会话里记，不参与保存。 */
  cursor?: { anchor: number; head: number } | null;
  /** 正文还没从磁盘读回来：会话只存了路径，干净标签不重复存一份全文。
   *  编辑器挂载前必须先补读，否则看到的是空文档。 */
  stale?: boolean;
}

/** 一个模式的全部可变状态。模式之间互不共享，切走再切回原样恢复。 */
export interface ModeSession {
  /** 仓库 / vault 根目录；简单模式为 null */
  root: string | null;
  /** 打开的全部文件；第一个是启动时恢复的，之后按打开顺序追加 */
  tabs: TabState[];
  /** 有焦点的栏：属性条、格式栏、面板都跟着主栏走，只有保存认焦点栏 */
  pane: Pane;
  /** 副栏是否存在：空窗格也算存在，用来在那边继续开文件 */
  splitOpen: boolean;
  /** 副栏那一组里选中的标签；空串表示副栏还没开文件 */
  splitTab: string;
  splitSide: SplitSide;
  /** 副栏尺寸：左右分屏是宽度，上下分屏是高度 */
  splitSize: number;
  /** 主栏那一组里选中的标签（会话投影指向它）；空串表示这一组是空的 */
  activeTab: string;
  /** 以下是"当前标签"的投影，面板与保存逻辑只认这几个字段 */
  docPath: string | null;
  /** 编辑器缓冲的镜像，供面板读取 */
  text: string;
  /** 磁盘上最后一份内容，用来判断是否真的改回去了 */
  saved: string;
  dirty: boolean;
  view: ViewMode;
  /** 当前工具 id；空串表示用该模式的第一个工具 */
  tool: string;
  panelOpen: boolean;
  /** 右栏当前标签；空串表示用第一个 */
  aside: string;
  asideOpen: boolean;
  /** 递增即要求编辑器重建状态；reloadTab 指明是哪一篇被外部改写了 */
  reload: number;
  reloadTab: string;
  /** 切换模式时记住滚动位置 */
  scroll: number;
  /** 源码模式下预览栏宽度 */
  preview: number;
  /** 源码模式下预览栏高度（窄窗口时改成上下排布） */
  previewHeight: number;
  /** 副栏的预览尺寸：两栏各拖各的 */
  splitPreview: number;
  splitPreviewHeight: number;
  /** 预览是否展开：两栏各一份 */
  previewOpen: boolean;
  splitPreviewOpen: boolean;
  /** 磁盘上的文件被别的程序改过，等用户决定覆盖还是重载 */
  external: boolean;
}

export interface ToolDef {
  id: string;
  /** 侧栏图标条上的按钮名：只出现在 tooltip 与无障碍标签里 */
  label: string;
  icon: Component<{ size?: number }>;
  Panel: Component;
}

/** 一个模式 = 一个应用：布局、工具、侧栏脚注都由它自带。 */
export interface ModeDef {
  id: ModeId;
  label: string;
  blurb: string;
  icon: Component<{ size?: number }>;
  views: ViewMode[];
  tools: ToolDef[];
  Workspace: Component;
  /** 侧栏底部的脚注：分支 / 变更 / 字数，由模式自己决定显示什么 */
  Footer: Component;
  /** 自带外壳：不渲染共享 TitleBar / ModeProvider，由 Workspace 接管整屏。
   *  目前只有笔记模式这样做，博客与简单模式保持原样。 */
  standalone?: boolean;
}

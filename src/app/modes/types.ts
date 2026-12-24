import type { Component } from "solid-js";
import type { LayoutNode } from "../../layout/layoutTree";

export type ModeId = "blog" | "notes" | "simple";
export type Route = "home" | ModeId;

/** 三种编辑模式：
 *  - source  源码：纯 markdown，等宽字体，无装饰
 *  - hybrid  混合：排版生效，标记保留但压暗
 *  - wysiwyg  所见即所得：标记隐藏，只留渲染结果（光标所在行临时露出）
 */
export type ViewMode = "source" | "hybrid" | "wysiwyg";

/** 几栏共用的那一档：全都一样才算"同一档"，否则 null。
 *
 *  分屏时顶栏那组控件改的是所有窗格，各栏已经不同的时候只能一个都不点亮——
 *  随手挑一栏点亮就是在撒谎。判定放在这里而不是组件里，博客与笔记共用同一条规则。 */
export function commonView(views: readonly ViewMode[]): ViewMode | null {
  const first = views[0];
  if (!first) return null;
  return views.every((view) => view === first) ? first : null;
}

export const MODE_IDS: ModeId[] = ["blog", "notes", "simple"];

/** 窗格标识：布局树里的叶子 id。老会话里的 "main" / "split" 迁移后仍是合法 id，
 *  所以历史数据不需要改写标签归属。 */
export type LeafId = string;

/** 分屏方向：左 / 右 / 上 / 下。 */
export type { SplitSide } from "../../layout/layoutTree";

/** 一栏的预览状态：开合、宽度、高度。按叶子各存一份，两栏各拖各的。 */
export interface PreviewState {
  open: boolean;
  size: number;
  height: number;
}

/** 虚拟标签：没有磁盘正文，由专用组件渲染。
 *  - console 站点控制台（一个仓库一个）
 *  - preview 开发服务器预览（一个仓库 + 端口一个）
 *  - covers 封面工作台（一个仓库一个，定位参数走 `app/covers`） */
export type VirtualKind = "console" | "preview" | "covers" | "graph" | "diff";

/** 一个打开着的文件。切换标签只是换一份投影，编辑器状态按 id 单独存。
 *  group 决定它挂在哪个叶子：每个叶子是独立的一组标签，各有自己的标签条。 */
export interface TabState {
  id: string;
  path: string | null;
  text: string;
  saved: string;
  dirty: boolean;
  external: boolean;
  scroll: number;
  group: LeafId;
  /** 这一篇自己的视图模式：同一栏的两篇可以一个源码一个直观。
   *  老会话没有这个字段，读的时候退回 `ModeSession.view`。 */
  view?: ViewMode;
  /** 光标位置：切回来落在原处，与笔记同构。只在会话里记，不参与保存。 */
  cursor?: { anchor: number; head: number } | null;
  /** 正文还没从磁盘读回来：会话只存了路径，干净标签不重复存一份全文。
   *  编辑器挂载前必须先补读，否则看到的是空文档。 */
  stale?: boolean;
  /** 虚拟标签：`path` 为 null，正文由 `SiteConsole` / `DevPreview` 渲染。
   *  同一个 `(kind, key)` 只允许一个实例，`openVirtual` 负责查重。 */
  virtual?: { kind: VirtualKind; key: string };
}

/** 一个模式的全部可变状态。模式之间互不共享，切走再切回原样恢复。 */
export interface ModeSession {
  /** 仓库 / vault 根目录。简单模式没有工作区：它的单位是文件，这里是当前
   *  活动标签父目录的派生值（相对图片回退等解析按它算），历史与"继续写"按文件记
   *  （见 `app/workspaces`）。 */
  root: string | null;
  /** 打开的全部文件；第一个是启动时恢复的，之后按打开顺序追加 */
  tabs: TabState[];
  /** 窗格布局：最多 4 叶的树，叶子按 id 各自持有标签。空叶子允许存在
   *  （刚分屏还没开文件），关掉整栏时才移除。 */
  layout: LayoutNode;
  /** 有焦点的叶子：属性条、格式栏、面板都跟着它走，只有保存认焦点栏 */
  activeLeaf: LeafId;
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
  /** 每叶的预览尺寸：两栏各拖各的 */
  previews: Record<LeafId, PreviewState>;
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

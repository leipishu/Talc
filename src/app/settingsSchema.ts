import type { FormatAction } from "../editor/format";
import { SCALE_MAX, SCALE_MIN } from "../editor/kit/toolbarDock";
import { defaultAppearance, sanitizeAppearance } from "./settingsAppearance";
import type { AppearanceSettings } from "./settingsAppearance";

/** 设置的形状、默认值与逐字段收敛。运行时状态与持久化在 `settings.ts`，
 *  这里只放纯数据与纯函数，方便单独测试与守住单文件行数预算。 */

export {
  ACCENTS,
  CODE_FONTS,
  RADIUS_VALUES,
  UI_FONTS,
  UI_SCALE_VALUES,
  defaultAppearance,
  sanitizeAppearance,
} from "./settingsAppearance";
export type {
  AccentMode,
  AccentName,
  BackgroundSettings,
  Density,
  FontSettings,
  Motion,
  ResolvedTheme,
  ScaleName,
  SizeName,
  ThemeMode,
  ThemeName,
  WidthName,
} from "./settingsAppearance";
export type { AppearanceSettings } from "./settingsAppearance";

export type DefaultView = "wysiwyg" | "hybrid" | "source";
/** 直观模式下的复制格式：Markdown 源文本 / 纯文本 / 富文本（兼容 Word） */
export type CopyFormat = "markdown" | "plain" | "rich";
export type AutosaveDelay = 1000 | 2000 | 5000;
export type TabSize = 2 | 4;
/** 格式栏停靠位置：顶部（默认，正文上方居中）/ 左侧 / 右侧 / 底部 */
export type ToolbarDock = "top" | "left" | "right" | "bottom";
export const TOOLBAR_DOCKS: ToolbarDock[] = ["top", "left", "right", "bottom"];
/** 格式栏缩放范围：定义在格式栏模块里，设置页与滚轮共用同一组边界 */
export {
  SCALE_MAX as TOOLBAR_SCALE_MAX,
  SCALE_MIN as TOOLBAR_SCALE_MIN,
} from "../editor/kit/toolbarDock";

/** 只有右键菜单才有的动作：工具栏上不存在剪切/复制这类按钮。 */
export type ContextEditAction = "cut" | "copy" | "paste" | "selectAll";

/** 可配置的一格：要么是 markdown 语法（工具栏与右键菜单共用），
 *  要么是右键菜单专属的编辑动作。 */
export type MenuItemId = FormatAction | ContextEditAction;

/** 可配置的全部条目。顺序即设置页里的顺序。 */
export const MENU_ITEMS: MenuItemId[] = [
  "cut",
  "copy",
  "paste",
  "selectAll",
  "bold",
  "italic",
  "strike",
  "code",
  "link",
  "wiki",
  "footnote",
  "h1",
  "h2",
  "h3",
  "quote",
  "bullet",
  "ordered",
  "task",
  "codeblock",
  "table",
  "rule",
];

function allMenuItems(): Record<MenuItemId, boolean> {
  return Object.fromEntries(MENU_ITEMS.map((id) => [id, true])) as Record<MenuItemId, boolean>;
}

export interface EditorSettings {
  /** 新文档默认进入的编辑模式 */
  defaultView: DefaultView;
  /** 直观模式下复制选区时写入剪贴板的格式 */
  copyFormat: CopyFormat;
  /** 源码模式显示行号 */
  lineNumbers: boolean;
  /** 博客模式的自动保存：默认开，与笔记模式对齐；不想要可以在设置里关掉 */
  blogAutosave: boolean;
  autosaveDelayMs: AutosaveDelay;
  spellcheck: boolean;
  tabSize: TabSize;
  closeBrackets: boolean;
  /** 源码模式预览栏默认展开 */
  previewOpen: boolean;
  /** 打字机模式：输入时当前行保持在视口约 45% 高度 */
  typewriter: boolean;
  /** 工具栏与右键菜单里显示哪些语法，逐项开关；缺省全开 */
  formatItems: Record<MenuItemId, boolean>;
  /** 格式栏停靠位置与缩放：拖动、滚轮或设置页都会写这两个字段 */
  toolbarDock: ToolbarDock;
  toolbarScale: number;
  /** 自定义斜杠片段的 JSON 文本（解析见 editor/snippets.ts） */
  snippets: string;
}

export interface ImmersiveSettings {
  /** 进入沉浸写作时切到原生全屏（隐藏任务栏） */
  fullscreen: boolean;
  /** 保留整条顶栏：品牌、模式、视图、主题、设置、窗口按钮 */
  keepTopBar: boolean;
  /** 顶栏隐藏时，仍在左上角保留模式切换入口 */
  keepModeSwitch: boolean;
  /** 保留侧栏图标条（默认收起面板，点击图标可展开） */
  keepSidebar: boolean;
  /** 保留底部状态栏 */
  keepStatusBar: boolean;
  /** 保留编辑器格式栏 */
  keepFormatBar: boolean;
  /** 显示悬浮退出按钮 */
  showExitHint: boolean;
}

export interface AppSettings {
  version: 5;
  appearance: AppearanceSettings;
  editor: EditorSettings;
  immersive: ImmersiveSettings;
  /** 快捷键覆盖：没有键 = 默认，null = 清空，字符串 = 自定义组合 */
  keybindings: Record<string, string | null>;
  advanced: { profiling: boolean };
}

export interface SettingsPatch {
  appearance?: Partial<AppearanceSettings>;
  editor?: Partial<EditorSettings>;
  immersive?: Partial<ImmersiveSettings>;
  /** 整表替换：增删改都由调用方基于当前表算出下一份 */
  keybindings?: Record<string, string | null>;
  advanced?: Partial<AppSettings["advanced"]>;
}

const VIEW_IDS: DefaultView[] = ["wysiwyg", "hybrid", "source"];
const COPY_FORMATS: CopyFormat[] = ["markdown", "plain", "rich"];
const DELAY_IDS: AutosaveDelay[] = [1000, 2000, 5000];
const TAB_IDS: TabSize[] = [2, 4];

const DEFAULTS: AppSettings = {
  version: 5,
  appearance: defaultAppearance(),
  editor: {
    defaultView: "wysiwyg",
    copyFormat: "markdown",
    lineNumbers: true,
    blogAutosave: true,
    autosaveDelayMs: 2000,
    spellcheck: true,
    tabSize: 2,
    closeBrackets: true,
    previewOpen: true,
    typewriter: false,
    formatItems: allMenuItems(),
    toolbarDock: "top",
    toolbarScale: 1,
    snippets: "",
  },
  immersive: {
    fullscreen: true,
    keepTopBar: false,
    keepModeSwitch: true,
    keepSidebar: true,
    keepStatusBar: false,
    keepFormatBar: true,
    showExitHint: true,
  },
  keybindings: {},
  advanced: { profiling: false },
};

function isOneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function numberOneOf<T extends number>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "number" && (allowed as readonly number[]).includes(value)
    ? (value as T)
    : fallback;
}

/** 缩放：坏值回默认，越界夹回范围，保留两位小数 */
function scaleOf(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const clamped = Math.min(SCALE_MAX, Math.max(SCALE_MIN, value));
  return Math.round(clamped * 100) / 100;
}

export function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** 逐项收敛：认识的项按布尔收，没写过的项保持默认（开）。 */
function sanitizeFormatItems(raw: unknown): Record<MenuItemId, boolean> {
  const source = object(raw);
  const out = allMenuItems();
  for (const id of MENU_ITEMS) out[id] = bool(source[id], true);
  return out;
}

function sanitizeImmersive(raw: unknown): ImmersiveSettings {
  const source = object(raw);
  const defaults = DEFAULTS.immersive;
  return {
    fullscreen: bool(source.fullscreen, defaults.fullscreen),
    keepTopBar: bool(source.keepTopBar, defaults.keepTopBar),
    keepModeSwitch: bool(source.keepModeSwitch, defaults.keepModeSwitch),
    keepSidebar: bool(source.keepSidebar, defaults.keepSidebar),
    keepStatusBar: bool(source.keepStatusBar, defaults.keepStatusBar),
    keepFormatBar: bool(source.keepFormatBar, defaults.keepFormatBar),
    showExitHint: bool(source.showExitHint, defaults.showExitHint),
  };
}

/** 快捷键覆盖逐条收敛：只收字符串或 null，未知命令键与坏值忽略。
 *  规范化（大小写、修饰键顺序）由 `keybindings/store` 读取时统一做。 */
function sanitizeKeybindings(raw: unknown): Record<string, string | null> {
  const source = object(raw);
  const out: Record<string, string | null> = {};
  for (const [id, value] of Object.entries(source)) {
    if (!/^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/.test(id)) continue;
    if (value === null) out[id] = null;
    else if (typeof value === "string" && value.length <= 40) out[id] = value;
  }
  return out;
}

/** 逐字段收敛：坏字段回默认，不因为一处坏值丢掉整份设置。 */
export function sanitize(raw: unknown): AppSettings {
  const root = object(raw);
  const editor = object(root.editor);
  const advanced = object(root.advanced);

  return {
    version: 5,
    appearance: sanitizeAppearance(root.appearance),
    editor: {
      defaultView: isOneOf(editor.defaultView, VIEW_IDS, DEFAULTS.editor.defaultView),
      copyFormat: isOneOf(editor.copyFormat, COPY_FORMATS, DEFAULTS.editor.copyFormat),
      lineNumbers: bool(editor.lineNumbers, DEFAULTS.editor.lineNumbers),
      blogAutosave: bool(editor.blogAutosave, DEFAULTS.editor.blogAutosave),
      autosaveDelayMs: numberOneOf(
        editor.autosaveDelayMs,
        DELAY_IDS,
        DEFAULTS.editor.autosaveDelayMs,
      ),
      spellcheck: bool(editor.spellcheck, DEFAULTS.editor.spellcheck),
      tabSize: numberOneOf(editor.tabSize, TAB_IDS, DEFAULTS.editor.tabSize),
      closeBrackets: bool(editor.closeBrackets, DEFAULTS.editor.closeBrackets),
      typewriter: bool(editor.typewriter, DEFAULTS.editor.typewriter),
      previewOpen: bool(editor.previewOpen, DEFAULTS.editor.previewOpen),
      // 旧键名（contextItems）读一次就够，之后只认 formatItems
      formatItems: sanitizeFormatItems(editor.formatItems ?? editor.contextItems),
      toolbarDock: isOneOf(editor.toolbarDock, TOOLBAR_DOCKS, DEFAULTS.editor.toolbarDock),
      snippets:
        typeof editor.snippets === "string"
          ? editor.snippets.slice(0, 20000)
          : DEFAULTS.editor.snippets,
      toolbarScale: scaleOf(editor.toolbarScale, DEFAULTS.editor.toolbarScale),
    },
    immersive: sanitizeImmersive(root.immersive),
    keybindings: sanitizeKeybindings(root.keybindings),
    advanced: { profiling: bool(advanced.profiling, DEFAULTS.advanced.profiling) },
  };
}

export function cloneDefaults(): AppSettings {
  return sanitize(JSON.parse(JSON.stringify(DEFAULTS)) as unknown);
}

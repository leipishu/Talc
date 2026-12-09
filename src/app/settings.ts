import { createMemo, createSignal } from "solid-js";
import type { FormatAction } from "../editor/format";
import { resetExtensions } from "./extensions";

export type AccentName = "talc" | "blue" | "amber" | "green" | "violet" | "rose";
export type SizeName = "s" | "m" | "l";
export type DefaultView = "wysiwyg" | "hybrid" | "source";
export type WidthName = "narrow" | "normal" | "wide";
export type ThemeMode = "dark" | "light" | "sepia" | "system";
/** 解析 system 之后真正落到 DOM 的主题。 */
export type ResolvedTheme = Exclude<ThemeMode, "system">;
/** 兼容旧调用点的名字：主题只有三档，system 只是输入模式。 */
export type ThemeName = ResolvedTheme;
export type Density = "compact" | "standard";
export type Motion = "system" | "full" | "reduced";
export type AutosaveDelay = 1000 | 2000 | 5000;
export type TabSize = 2 | 4;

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

export interface AppearanceSettings {
  theme: ThemeMode;
  accent: AccentName;
  size: SizeName;
  /** 正文栏宽 */
  width: WidthName;
  /** 类纸张背景 */
  paper: boolean;
  density: Density;
  motion: Motion;
}

export interface EditorSettings {
  /** 新文档默认进入的编辑模式 */
  defaultView: DefaultView;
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
  /** 工具栏与右键菜单里显示哪些语法，逐项开关；缺省全开 */
  formatItems: Record<MenuItemId, boolean>;
}

export interface AppSettings {
  version: 3;
  appearance: AppearanceSettings;
  editor: EditorSettings;
  advanced: { profiling: boolean };
}

export interface SettingsPatch {
  appearance?: Partial<AppearanceSettings>;
  editor?: Partial<EditorSettings>;
  advanced?: Partial<AppSettings["advanced"]>;
}

const KEY = "talc.settings.v2";
const LEGACY_KEY = "talc.settings";

const ACCENT_IDS: AccentName[] = ["talc", "blue", "amber", "green", "violet", "rose"];
const SIZE_IDS: SizeName[] = ["s", "m", "l"];
const WIDTH_IDS: WidthName[] = ["narrow", "normal", "wide"];
const VIEW_IDS: DefaultView[] = ["wysiwyg", "hybrid", "source"];
const THEME_IDS: ThemeMode[] = ["dark", "light", "sepia", "system"];
const DENSITY_IDS: Density[] = ["compact", "standard"];
const MOTION_IDS: Motion[] = ["system", "full", "reduced"];
const DELAY_IDS: AutosaveDelay[] = [1000, 2000, 5000];
const TAB_IDS: TabSize[] = [2, 4];

export const ACCENTS: { id: AccentName; label: string }[] = [
  { id: "talc", label: "settings.accentTalc" },
  { id: "blue", label: "settings.accentBlue" },
  { id: "amber", label: "settings.accentAmber" },
  { id: "green", label: "settings.accentGreen" },
  { id: "violet", label: "settings.accentViolet" },
  { id: "rose", label: "settings.accentRose" },
];

const params = new URLSearchParams(window.location.search);

function urlTheme(): ThemeMode {
  const asked = params.get("theme");
  return asked === "light" || asked === "sepia" || asked === "dark" ? asked : "dark";
}

const DEFAULTS: AppSettings = {
  version: 3,
  appearance: {
    theme: urlTheme(),
    accent: "talc",
    size: "m",
    width: "normal",
    paper: false,
    density: "standard",
    motion: "system",
  },
  editor: {
    defaultView: "wysiwyg",
    lineNumbers: true,
    blogAutosave: true,
    autosaveDelayMs: 2000,
    spellcheck: true,
    tabSize: 2,
    closeBrackets: true,
    previewOpen: true,
    formatItems: allMenuItems(),
  },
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

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** 逐项收敛：认识的项按布尔收，没写过的项保持默认（开）。 */
function sanitizeFormatItems(raw: unknown): Record<MenuItemId, boolean> {
  const source = object(raw);
  const out = allMenuItems();
  for (const id of MENU_ITEMS) out[id] = bool(source[id], true);
  return out;
}

/** 逐字段收敛：坏字段回默认，不因为一处坏值丢掉整份设置。 */
export function sanitize(raw: unknown): AppSettings {
  const root = object(raw);
  const appearance = object(root.appearance);
  const editor = object(root.editor);
  const advanced = object(root.advanced);
  const fallback = DEFAULTS.appearance.theme;

  return {
    version: 3,
    appearance: {
      theme: isOneOf(appearance.theme, THEME_IDS, fallback),
      accent: isOneOf(appearance.accent, ACCENT_IDS, DEFAULTS.appearance.accent),
      size: isOneOf(appearance.size, SIZE_IDS, DEFAULTS.appearance.size),
      width: isOneOf(appearance.width, WIDTH_IDS, DEFAULTS.appearance.width),
      paper: bool(appearance.paper, DEFAULTS.appearance.paper),
      density: isOneOf(appearance.density, DENSITY_IDS, DEFAULTS.appearance.density),
      motion: isOneOf(appearance.motion, MOTION_IDS, DEFAULTS.appearance.motion),
    },
    editor: {
      defaultView: isOneOf(editor.defaultView, VIEW_IDS, DEFAULTS.editor.defaultView),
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
      previewOpen: bool(editor.previewOpen, DEFAULTS.editor.previewOpen),
      // 旧键名（contextItems）读一次就够，之后只认 formatItems
      formatItems: sanitizeFormatItems(editor.formatItems ?? editor.contextItems),
    },
    advanced: { profiling: bool(advanced.profiling, DEFAULTS.advanced.profiling) },
  };
}

function cloneDefaults(): AppSettings {
  return sanitize(JSON.parse(JSON.stringify(DEFAULTS)) as unknown);
}

function persist(next: AppSettings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 配额不足时放弃持久化；本次会话内的改动仍然生效
  }
}

/** v1 是扁平字段；迁移之后旧 key 保留不删，便于回退排查。 */
function migrateLegacy(raw: unknown): AppSettings {
  const item = object(raw);
  return sanitize({
    version: 3,
    appearance: {
      accent: item.accent,
      size: item.size,
      width: item.width,
      paper: item.paper,
    },
    editor: {
      defaultView: item.defaultView,
      lineNumbers: item.lineNumbers,
      blogAutosave: item.autosave,
    },
  });
}

function load(): AppSettings {
  const stored = window.localStorage.getItem(KEY);
  if (stored) {
    try {
      const raw = object(JSON.parse(stored));
      const next = sanitize(raw);
      // v2 时代博客自动保存默认关，存下来的 false 分不清是"默认值"还是
      // "用户主动关掉"。补齐这条功能时统一打开一次，之后的选择照常尊重。
      if (raw.version !== 3) {
        next.editor.blogAutosave = true;
        persist(next);
      }
      return next;
    } catch {
      // 坏载荷继续尝试 v1，最后回默认
    }
  }

  const legacy = window.localStorage.getItem(LEGACY_KEY);
  if (legacy) {
    try {
      const next = migrateLegacy(JSON.parse(legacy));
      persist(next);
      return next;
    } catch {
      // 同上
    }
  }

  return cloneDefaults();
}

export const [settings, setSettingsSignal] = createSignal<AppSettings>(load());
/** 沉浸写作：只留纸，其余全部隐藏。 */
export const [immersive, setImmersive] = createSignal(false);
export const [settingsOpen, setSettingsOpen] = createSignal(false);

/** 设置落到 DOM 上：主题色、字号、密度、动效都靠属性驱动 CSS，不触发重渲染。
 *  只写变了的键：`dataset` 每写一次都会让整棵树作废一次样式，一次设置改动里
 *  有五六个字段没变，没必要陪着一起失效。 */
function setData(key: string, value: string): void {
  const root = document.documentElement;
  if (root.dataset[key] !== value) root.dataset[key] = value;
}

export function applySettings(next: AppSettings): void {
  setData("size", next.appearance.size);
  setData("accent", next.appearance.accent);
  setData("width", next.appearance.width);
  setData("paper", next.appearance.paper ? "on" : "off");
  setData("density", next.appearance.density);
  setData("motion", next.appearance.motion);
}

export function updateSettings(patch: SettingsPatch): void {
  const current = settings();
  const merged: AppSettings = {
    version: 3,
    appearance: { ...current.appearance, ...patch.appearance },
    editor: { ...current.editor, ...patch.editor },
    advanced: { ...current.advanced, ...patch.advanced },
  };
  setSettingsSignal(merged);
  persist(merged);
  applySettings(merged);
}

/** 恢复本机设置，不影响各库/各仓库自己的配置。扩展开关是同一台机器上的偏好，一并恢复。 */
export function resetSettings(): void {
  const next = cloneDefaults();
  setSettingsSignal(next);
  persist(next);
  applySettings(next);
  resetExtensions();
}

/** 系统主题解析：settings 里的 system 只是输入，落到 DOM 的必须是三档之一。 */
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
const [systemDark, setSystemDark] = createSignal(darkQuery.matches);
darkQuery.addEventListener("change", (event) => setSystemDark(event.matches));

export const theme = createMemo<ResolvedTheme>(() => {
  const mode = settings().appearance.theme;
  if (mode !== "system") return mode;
  return systemDark() ? "dark" : "light";
});

export function setTheme(next: ResolvedTheme): void {
  updateSettings({ appearance: { theme: next } });
}

export function setThemeMode(next: ThemeMode): void {
  updateSettings({ appearance: { theme: next } });
}

const THEME_ORDER: ResolvedTheme[] = ["dark", "light", "sepia"];

export function cycleTheme(): void {
  const index = THEME_ORDER.indexOf(theme());
  setTheme(THEME_ORDER[(index + 1) % THEME_ORDER.length]);
}

export function toggleImmersive(): void {
  setImmersive(!immersive());
}

/** 换主题要整棵树重算一次样式（主题色是挂在 `:root` 上的自定义属性）。
 *  这一次重算躲不掉，但可以不让它带出一场动画：`.paper`、侧栏、几千行笔记
 *  与预览里的每个元素都写了 `transition: background/color`，属性一变，
 *  它们会各自开一条过渡，接下来每帧都要重新解析样式与重绘——切一次主题掉
 *  几十帧，肉眼就是"卡"。
 *
 *  所以先把带过渡的元素冻住一帧：挂上 `data-theme-swap`，换掉 `data-theme`，
 *  强制一次样式重算让新配色在没有过渡的情况下落地，再把标记摘掉。摘掉时
 *  颜色已经换完，不会补一段动画。见 `motion.css` 里对应的规则。 */
export function applyTheme(next: ResolvedTheme): void {
  const root = document.documentElement;
  if (root.dataset.theme === next) return;

  root.dataset.themeSwap = "";
  root.dataset.theme = next;
  // 必须当场把样式重算推完：否则浏览器可能把重算推迟到标记摘掉之后，
  // 过渡照样会被触发，白忙一场。读自定义属性只会强制样式，不强制布局。
  void getComputedStyle(root).getPropertyValue("--bg-win");
  delete root.dataset.themeSwap;
}

applySettings(settings());
// 首帧之前就把主题属性挂上，避免刷新时先闪一下深色
applyTheme(theme());

import { createMemo, createSignal } from "solid-js";
import { applyAppearance } from "./appearanceCss";
import { resetExtensions } from "./extensions";
import {
  cloneDefaults,
  object,
  sanitize,
  type AppSettings,
  type ResolvedTheme,
  type SettingsPatch,
  type ThemeMode,
} from "./settingsSchema";

export {
  ACCENTS,
  CODE_FONTS,
  MENU_ITEMS,
  RADIUS_VALUES,
  UI_FONTS,
  UI_SCALE_VALUES,
  sanitize,
  TOOLBAR_DOCKS,
  TOOLBAR_SCALE_MAX,
  TOOLBAR_SCALE_MIN,
} from "./settingsSchema";
export type {
  AccentMode,
  AccentName,
  AppearanceSettings,
  AutosaveDelay,
  BackgroundSettings,
  ContextEditAction,
  CopyFormat,
  DefaultView,
  Density,
  EditorSettings,
  FontSettings,
  ImmersiveSettings,
  MenuItemId,
  Motion,
  ResolvedTheme,
  ScaleName,
  SettingsPatch,
  SizeName,
  TabSize,
  ToolbarDock,
  ThemeMode,
  ThemeName,
  WidthName,
} from "./settingsSchema";

const KEY = "talc.settings.v2";
const LEGACY_KEY = "talc.settings";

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
    version: 5,
    appearance: {
      accent: item.accent,
      size: item.size,
      width: item.width,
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
      if (raw.version !== 5) {
        if (raw.version !== 3 && raw.version !== 4) next.editor.blogAutosave = true;
        // v4 的沉浸设置默认隐藏侧栏；v5 改为默认保留图标条、面板收起
        if (raw.version === 4) next.immersive.keepSidebar = true;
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
  setData("width", next.appearance.width);
  setData("density", next.appearance.density);
  setData("motion", next.appearance.motion);
  applyAppearance(next.appearance);
}

export function updateSettings(patch: SettingsPatch): void {
  const current = settings();
  const merged: AppSettings = {
    version: 5,
    appearance: { ...current.appearance, ...patch.appearance },
    editor: { ...current.editor, ...patch.editor },
    immersive: { ...current.immersive, ...patch.immersive },
    keybindings: patch.keybindings ?? current.keybindings,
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

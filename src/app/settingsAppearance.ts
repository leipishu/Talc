/** 外观设置的形状、色板与逐字段收敛。
 *
 *  从 settingsSchema 拆出来是因为个性化项变多之后那个文件已经贴着行数上限；
 *  这里只放纯数据与纯函数，DOM 应用逻辑在 appearanceCss.ts。 */

export type AccentName = "sage" | "mist" | "clay" | "iris" | "rose" | "amber" | "slate" | "teal";
export type AccentMode = "preset" | "custom" | "system";
export type SizeName = "s" | "m" | "l";
export type ScaleName = SizeName;
export type DefaultView = "wysiwyg" | "hybrid" | "source";
export type WidthName = "narrow" | "normal" | "wide";
export type ThemeMode = "dark" | "light" | "sepia" | "system";
/** 解析 system 之后真正落到 DOM 的主题。 */
export type ResolvedTheme = Exclude<ThemeMode, "system">;
/** 兼容旧调用点的名字：主题只有三档，system 只是输入模式。 */
export type ThemeName = ResolvedTheme;
export type Density = "compact" | "standard";
export type Motion = "system" | "full" | "reduced";

export interface FontSettings {
  /** 空串表示用 CSS 里的默认字体栈 */
  ui: string;
  /** 同时作用于预览里的行内代码与源码编辑区 */
  code: string;
}

export interface BackgroundSettings {
  /** 压缩后的 data URL；空串表示没有背景图 */
  data: string;
  /** 模糊半径，像素 0 ~ 40 */
  blur: number;
  /** 背景可见度（图片层不透明度），0.1 ~ 1 */
  visibility: number;
  /** 组件不透明度（界面表面不透明度），0 ~ 1 */
  componentOpacity: number;
  /** 透明背景：隐藏自定义图，让桌面透过窗口显示 */
  transparent: boolean;
}

export interface AppearanceSettings {
  theme: ThemeMode;
  accent: AccentName;
  accentMode: AccentMode;
  accentCustom: string;
  fonts: FontSettings;
  background: BackgroundSettings;
  size: SizeName;
  uiScale: ScaleName;
  radius: ScaleName;
  width: WidthName;
  density: Density;
  motion: Motion;
}

export const ACCENTS: { id: AccentName; label: string }[] = [
  { id: "sage", label: "settings.accentSage" },
  { id: "mist", label: "settings.accentMist" },
  { id: "clay", label: "settings.accentClay" },
  { id: "iris", label: "settings.accentIris" },
  { id: "rose", label: "settings.accentRose" },
  { id: "amber", label: "settings.accentAmber" },
  { id: "slate", label: "settings.accentSlate" },
  { id: "teal", label: "settings.accentTeal" },
];

/** 字体档位。值是完整的 font-family 栈，空串 = 恢复默认。 */
export const UI_FONTS: { label: string; value: string }[] = [
  { label: "settings.fontDefault", value: "" },
  {
    label: "settings.fontPingfang",
    value: '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
  },
  { label: "settings.fontYahei", value: '"Microsoft YaHei", system-ui, sans-serif' },
  {
    label: "settings.fontNoto",
    value: '"Noto Sans SC", "Source Han Sans SC", system-ui, sans-serif',
  },
  { label: "settings.fontSerif", value: '"Songti SC", "SimSun", Georgia, serif' },
];

export const CODE_FONTS: { label: string; value: string }[] = [
  { label: "settings.fontDefault", value: "" },
  { label: "settings.fontJetbrains", value: '"JetBrains Mono", Consolas, monospace' },
  {
    label: "settings.fontCascadia",
    value: '"Cascadia Mono", "Cascadia Code", Consolas, monospace',
  },
  { label: "settings.fontSarasa", value: '"Sarasa Mono SC", "Noto Sans Mono CJK SC", monospace' },
  { label: "settings.fontConsolas", value: "Consolas, monospace" },
];

/** 圆角与界面字号只是改令牌值，不碰 CSS 文件里的选择器。 */
export const RADIUS_VALUES: Record<ScaleName, [string, string, string, string]> = {
  s: ["4px", "6px", "8px", "10px"],
  m: ["5px", "7px", "10px", "14px"],
  l: ["7px", "10px", "13px", "18px"],
};

export const UI_SCALE_VALUES: Record<ScaleName, [string, string, string]> = {
  s: ["11px", "12px", "12.5px"],
  m: ["11px", "12.5px", "13px"],
  l: ["12px", "13.5px", "14px"],
};

const ACCENT_IDS: AccentName[] = ACCENTS.map((item) => item.id);
const SIZE_IDS: SizeName[] = ["s", "m", "l"];
const WIDTH_IDS: WidthName[] = ["narrow", "normal", "wide"];
const THEME_IDS: ThemeMode[] = ["dark", "light", "sepia", "system"];
const ACCENT_MODE_IDS: AccentMode[] = ["preset", "custom", "system"];
const DENSITY_IDS: Density[] = ["compact", "standard"];
const MOTION_IDS: Motion[] = ["system", "full", "reduced"];

/** 旧色板到新色板的映射：存下来的旧偏好不能变成默认绿。 */
const LEGACY_ACCENTS: Record<string, AccentName> = {
  talc: "sage",
  green: "sage",
  blue: "mist",
  amber: "amber",
  violet: "iris",
  rose: "rose",
};

export function defaultTheme(): ThemeMode {
  // 纯逻辑单测跑在 node 环境，没有 window；浏览器里才读 URL 覆盖。
  const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const asked = params.get("theme");
  return asked === "light" || asked === "sepia" || asked === "dark" ? asked : "dark";
}

export function defaultAppearance(): AppearanceSettings {
  return {
    theme: defaultTheme(),
    accent: "sage",
    accentMode: "preset",
    accentCustom: "#5e7a66",
    fonts: { ui: "", code: "" },
    background: { data: "", blur: 6, visibility: 0.85, componentOpacity: 0.75, transparent: false },
    size: "m",
    uiScale: "m",
    radius: "m",
    width: "normal",
    density: "standard",
    motion: "system",
  };
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function accentOf(value: unknown, fallback: AccentName): AccentName {
  if (typeof value !== "string") return fallback;
  if ((ACCENT_IDS as string[]).includes(value)) return value as AccentName;
  return LEGACY_ACCENTS[value] ?? fallback;
}

/** 十六进制颜色是唯一接受的自定义色格式；其余一律回默认。 */
function colorOf(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const color = value.trim().toLowerCase();
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/.test(color) ? color : fallback;
}

/** 字体族白名单：只留字体名、逗号、引号与常见标点，杜绝 CSS 注入。 */
function familyOf(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[^\p{L}\p{N}\s,."'_-]/gu, "")
    .trim()
    .slice(0, 200);
}

/** 只接受我们写出的 JPEG/PNG/WebP 这类 base64 图，坏值直接不当背景。 */
function imageOf(value: unknown): string {
  if (typeof value !== "string" || value.length > 3_000_000) return "";
  return /^data:image\/(?:png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : "";
}

function rangeOf(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.round(Math.min(max, Math.max(min, value)) * 100) / 100;
}

function boolOf(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** 逐字段收敛：坏字段回默认，不因为一个自定义色写错就丢掉整份外观设置。 */
export function sanitizeAppearance(raw: unknown): AppearanceSettings {
  const source = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const fonts = source.fonts !== null && typeof source.fonts === "object" ? source.fonts : {};
  const background =
    source.background !== null && typeof source.background === "object" ? source.background : {};
  const f = fonts as Record<string, unknown>;
  const b = background as Record<string, unknown>;
  const defaults = defaultAppearance();

  return {
    theme: isOneOf(source.theme, THEME_IDS, defaults.theme),
    accent: accentOf(source.accent, defaults.accent),
    accentMode: isOneOf(source.accentMode, ACCENT_MODE_IDS, defaults.accentMode),
    accentCustom: colorOf(source.accentCustom, defaults.accentCustom),
    fonts: { ui: familyOf(f.ui), code: familyOf(f.code) },
    background: {
      data: imageOf(b.data),
      blur: rangeOf(b.blur, 0, 40, defaults.background.blur),
      // 旧版把图片不透明度叫 opacity，迁移成新的「背景可见度」
      visibility: rangeOf(b.visibility ?? b.opacity, 0.1, 1, defaults.background.visibility),
      componentOpacity: rangeOf(b.componentOpacity, 0, 1, defaults.background.componentOpacity),
      transparent: boolOf(b.transparent, defaults.background.transparent),
    },
    size: isOneOf(source.size, SIZE_IDS, defaults.size),
    uiScale: isOneOf(source.uiScale, SIZE_IDS, defaults.uiScale),
    radius: isOneOf(source.radius, SIZE_IDS, defaults.radius),
    width: isOneOf(source.width, WIDTH_IDS, defaults.width),
    density: isOneOf(source.density, DENSITY_IDS, defaults.density),
    motion: isOneOf(source.motion, MOTION_IDS, defaults.motion),
  };
}

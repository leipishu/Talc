import { RADIUS_VALUES, UI_SCALE_VALUES } from "./settingsAppearance";
import type { AppearanceSettings } from "./settingsAppearance";

/** 外观设置 → DOM 的落点。settings.ts 只负责状态与持久化，这里只写样式属性，
 *  两者都不碰组件树：换主题/字体/背景不需要重渲染任何界面。 */

function setVar(root: HTMLElement, name: string, value: string): void {
  if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
}

function setData(root: HTMLElement, key: string, value: string): void {
  if (root.dataset[key] !== value) root.dataset[key] = value;
}

/** 自定义色在实心按钮上的前景色：按相对亮度选黑白，避免浅色底配白字。 */
function inkOf(hex: string): string {
  const full = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  const channel = (at: number): number => {
    const value = Number.parseInt(full.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance > 0.42 ? "#1b1b1d" : "#ffffff";
}

/** 格式栏的毛玻璃托底：组件不透明度越低，底越不容易看清，就多补一点模糊；
 *  背景不透明度设得比表面更轻一点，避免整条工具栏显得笨重。 */
function glassOf(
  background: AppearanceSettings["background"],
  imageOn: boolean,
): { alpha: number; blur: number } {
  if (background.transparent) return { alpha: 0.6, blur: 24 };
  if (!imageOn) return { alpha: 1, blur: 0 };
  const opacity = background.componentOpacity;
  return {
    alpha: opacity >= 1 ? 1 : Math.max(opacity * 0.8, 0.42),
    blur: opacity >= 0.98 ? 0 : Math.round(6 + (1 - opacity) * 20),
  };
}

/** 预设色由 CSS 的 data-accent 规则给；自定义/系统色走内联变量。 */
function accentBase(appearance: AppearanceSettings): string {
  if (appearance.accentMode === "custom") return appearance.accentCustom;
  if (appearance.accentMode === "system") return "AccentColor";
  return "";
}

export function applyAppearance(appearance: AppearanceSettings): void {
  const root = document.documentElement;
  const custom = appearance.accentMode === "custom";

  setData(root, "accent", appearance.accent);
  setData(root, "accentMode", appearance.accentMode);
  setVar(root, "--accent-base", accentBase(appearance));
  setVar(root, "--accent-ink", custom ? inkOf(appearance.accentCustom) : "");

  setVar(root, "--font-ui", appearance.fonts.ui);
  setVar(root, "--font-mono", appearance.fonts.code);
  setVar(root, "--font-source", appearance.fonts.code);

  const background = appearance.background;
  const imageOn = background.data !== "" && !background.transparent;
  const glass = glassOf(background, imageOn);
  // 统一毛玻璃：底板、控件、浮层共用同一个玻璃不透明度；只有透明背景模式
  // 需要把底板降到 0 让桌面透出来，控件与浮层各自保留可读下限。
  const surfaceAlpha = background.transparent ? 0 : glass.alpha;
  const controlAlpha = background.transparent ? 0.62 : glass.alpha;

  setVar(root, "--bg-image", imageOn ? `url("${background.data}")` : "none");
  setVar(root, "--bg-blur", `${background.blur}px`);
  setVar(root, "--bg-opacity", String(background.visibility));
  setVar(root, "--surface-alpha", `${Math.round(surfaceAlpha * 100)}%`);
  setVar(root, "--glass-alpha", String(glass.alpha));
  setVar(root, "--glass-blur", `${glass.blur}px`);
  setVar(root, "--control-alpha", `${Math.round(controlAlpha * 100)}%`);
  if (imageOn) setData(root, "bg", "on");
  else delete root.dataset.bg;
  if (background.transparent) setData(root, "transparent", "on");
  else delete root.dataset.transparent;

  const radius = RADIUS_VALUES[appearance.radius];
  setVar(root, "--r-sm", radius[0]);
  setVar(root, "--r-md", radius[1]);
  setVar(root, "--r-lg", radius[2]);
  setVar(root, "--r-xl", radius[3]);

  const scale = UI_SCALE_VALUES[appearance.uiScale];
  setVar(root, "--fs-meta", scale[0]);
  setVar(root, "--fs-ui", scale[1]);
  setVar(root, "--fs-ui-lg", scale[2]);
}

import { createSignal } from "solid-js";

export type AccentName = "talc" | "blue" | "amber" | "green" | "violet" | "rose";
export type SizeName = "s" | "m" | "l";
export type DefaultView = "wysiwyg" | "hybrid" | "source";
export type WidthName = "narrow" | "normal" | "wide";

export interface Settings {
  accent: AccentName;
  size: SizeName;
  /** 正文栏宽 */
  width: WidthName;
  /** 类纸张背景 */
  paper: boolean;
  /** 源码模式显示行号 */
  lineNumbers: boolean;
  /** 停止输入后自动保存 */
  autosave: boolean;
  /** 新文档默认进入的编辑模式 */
  defaultView: DefaultView;
}

const KEY = "talc.settings";

export const ACCENTS: { id: AccentName; label: string }[] = [
  { id: "talc", label: "滑石" },
  { id: "blue", label: "海蓝" },
  { id: "amber", label: "琥珀" },
  { id: "green", label: "松绿" },
  { id: "violet", label: "鸢尾" },
  { id: "rose", label: "绯红" },
];

const DEFAULTS: Settings = {
  accent: "talc",
  size: "m",
  width: "normal",
  paper: false,
  lineNumbers: true,
  autosave: false,
  defaultView: "wysiwyg",
};

function read(): Settings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Settings) };
  } catch {
    return DEFAULTS;
  }
}

export const [settings, setSettingsSignal] = createSignal<Settings>(read());
/** 沉浸写作：只留纸，其余全部隐藏。 */
export const [immersive, setImmersive] = createSignal(false);
export const [settingsOpen, setSettingsOpen] = createSignal(false);

/** 设置落到 DOM 上：主题色与字号都靠属性驱动 CSS，不触发重渲染。 */
export function applySettings(next: Settings): void {
  document.documentElement.dataset.size = next.size;
  document.documentElement.dataset.accent = next.accent;
  document.documentElement.dataset.width = next.width;
  document.documentElement.dataset.paper = next.paper ? "on" : "off";
}

export function updateSettings(patch: Partial<Settings>): void {
  const merged = { ...settings(), ...patch };
  setSettingsSignal(merged);
  window.localStorage.setItem(KEY, JSON.stringify(merged));
  applySettings(merged);
}

export function toggleImmersive(): void {
  setImmersive(!immersive());
}

applySettings(settings());

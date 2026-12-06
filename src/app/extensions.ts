import { createSignal } from "solid-js";
import {
  FEATURE_DEFAULTS,
  sanitizeFeatures,
  type ExtFeature,
  type FeatureMode,
  type FeatureSettings,
} from "./features";

/** 扩展能力开关单独存一个键。
 *
 *  设置中心的其余字段在 `settings.ts` 里逐字段收敛，那一份已经贴着行数上限；
 *  这组开关与主题/编辑器偏好无关，单独一份既好重置，也不至于把设置模块再撑大。 */
const KEY = "talc.extensions.v1";

function load(): FeatureSettings {
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored) return sanitizeFeatures(JSON.parse(stored));
  } catch {
    // 坏载荷回默认；设置项坏了不该拦住启动
  }
  return sanitizeFeatures(FEATURE_DEFAULTS);
}

function persist(next: FeatureSettings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 配额不足时放弃持久化；本次会话内仍然生效
  }
}

export const [extensions, setExtensions] = createSignal<FeatureSettings>(load());

export function setFeature(mode: FeatureMode, feature: ExtFeature, on: boolean): void {
  const next: FeatureSettings = {
    ...extensions(),
    [mode]: { ...extensions()[mode], [feature]: on },
  };
  setExtensions(next);
  persist(next);
}

export function resetExtensions(): void {
  const next = sanitizeFeatures(FEATURE_DEFAULTS);
  setExtensions(next);
  persist(next);
}

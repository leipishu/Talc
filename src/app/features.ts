/** 编辑器扩展能力（数学公式 / Mermaid / 白板 / GitHub 链接 / 提示块 / 容器提示块）的开关表。
 *
 *  三个模式各有一份：博客是发布出口，默认只开数学公式与两类提示块；图表、白板
 *  与 GitHub 链接要用户自己打开。这里只放纯数据与纯函数，真正读设置的入口在
 *  `src/ext/features.ts`，避免设置模块与渲染模块互相 import。 */

export type ExtFeature = "math" | "mermaid" | "canvas" | "github" | "callout" | "container";
export type FeatureMode = "blog" | "notes" | "simple";
export type FeatureFlags = Record<ExtFeature, boolean>;
export type FeatureSettings = Record<FeatureMode, FeatureFlags>;

export const EXT_FEATURES: ExtFeature[] = [
  "math",
  "mermaid",
  "canvas",
  "github",
  "callout",
  "container",
];
export const FEATURE_MODES: FeatureMode[] = ["blog", "notes", "simple"];

export const FEATURE_DEFAULTS: FeatureSettings = {
  blog: {
    math: true,
    mermaid: false,
    canvas: false,
    github: false,
    callout: true,
    container: true,
  },
  notes: { math: true, mermaid: true, canvas: true, github: true, callout: true, container: true },
  simple: {
    math: true,
    mermaid: true,
    canvas: true,
    github: false,
    callout: true,
    container: true,
  },
};

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** 逐项收敛：坏值回默认，不因为一处坏值把整组开关丢掉。 */
function flags(raw: unknown, fallback: FeatureFlags): FeatureFlags {
  const item = object(raw);
  return {
    math: flag(item.math, fallback.math),
    mermaid: flag(item.mermaid, fallback.mermaid),
    canvas: flag(item.canvas, fallback.canvas),
    github: flag(item.github, fallback.github),
    callout: flag(item.callout, fallback.callout),
    container: flag(item.container, fallback.container),
  };
}

export function sanitizeFeatures(raw: unknown): FeatureSettings {
  const root = object(raw);
  return {
    blog: flags(root.blog, FEATURE_DEFAULTS.blog),
    notes: flags(root.notes, FEATURE_DEFAULTS.notes),
    simple: flags(root.simple, FEATURE_DEFAULTS.simple),
  };
}

export function mergeFeatures(
  current: FeatureSettings,
  patch?: Partial<Record<FeatureMode, Partial<FeatureFlags>>>,
): FeatureSettings {
  return {
    blog: { ...current.blog, ...patch?.blog },
    notes: { ...current.notes, ...patch?.notes },
    simple: { ...current.simple, ...patch?.simple },
  };
}

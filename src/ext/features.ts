import { extensions } from "../app/extensions";
import type { ExtFeature, FeatureFlags, FeatureMode } from "../app/features";

/** 渲染层读开关的唯一入口。读的是信号，所以在 effect / 组件里调用会自动跟随变化。 */
export function featuresOf(mode: FeatureMode): FeatureFlags {
  return extensions()[mode];
}

export function featureOn(mode: FeatureMode, feature: ExtFeature): boolean {
  return extensions()[mode][feature];
}

/** 这个模式一个扩展块都没有：编辑器可以跳过整段扫描。 */
export function anyFeature(mode: FeatureMode): boolean {
  const flags = extensions()[mode];
  return flags.math || flags.mermaid || flags.canvas || flags.github;
}
